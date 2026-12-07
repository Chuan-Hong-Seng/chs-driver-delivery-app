import "server-only";
import path from "node:path";
import { Document, Font, Page, renderToBuffer, StyleSheet, Text, View } from "@react-pdf/renderer";
import { fmtDT, fmtQty, money } from "@/lib/format";
import { translate } from "@/lib/i18n";
import { DENOMS, type DayReport } from "@/lib/stop";

// The daily collection report as an A4 PDF, for the driver to save and the office to print.
// Noto Sans SC (SIL Open Font Licence) is embedded so Chinese prints; react-pdf only embeds the characters used.

const FONT_DIR = path.join(process.cwd(), "src", "fonts");
let fontsReady = false;
function registerFonts() {
  if (fontsReady) return;
  Font.register({
    family: "NotoSansSC",
    fonts: [
      { src: path.join(FONT_DIR, "NotoSansSC-Regular.ttf"), fontWeight: 400 },
      { src: path.join(FONT_DIR, "NotoSansSC-Bold.ttf"), fontWeight: 700 },
    ],
  });
  // Chinese has no spaces: allow a line break between any two Chinese characters.
  Font.registerHyphenationCallback((word) => word.match(/[　-鿿＀-￯]|[^　-鿿＀-￯]+/g) ?? [word]);
  fontsReady = true;
}

/** Both languages, Chinese first: "现金 Cash". */
const L = (k: string, ...a: (string | number)[]) => {
  const zh = translate("zh", k, ...a);
  const en = translate("en", k, ...a);
  return zh === en ? zh : `${zh} ${en}`;
};
const cell = (v: number) => (v ? money(v) : "");

const s = StyleSheet.create({
  page: { fontFamily: "NotoSansSC", fontSize: 8, padding: 24, color: "#1c1917" },
  head: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end", marginBottom: 8 },
  company: { fontSize: 13, fontWeight: 700 },
  title: { fontSize: 11, fontWeight: 700 },
  muted: { color: "#78716c" },
  badge: { fontSize: 8, color: "#6d28d9", fontWeight: 700 },
  warn: { backgroundColor: "#fef3c7", padding: 4, marginBottom: 6, fontWeight: 700 },
  stats: { flexDirection: "row", gap: 6, marginBottom: 8 },
  stat: { flex: 1, borderWidth: 0.5, borderColor: "#d6d3d1", borderRadius: 3, padding: 4, alignItems: "center" },
  statV: { fontSize: 11, fontWeight: 700 },
  h: { fontSize: 9, fontWeight: 700, marginTop: 8, marginBottom: 3 },
  table: { borderWidth: 0.5, borderColor: "#d6d3d1" },
  tr: { flexDirection: "row", borderBottomWidth: 0.5, borderColor: "#e7e5e4" },
  th: { backgroundColor: "#f5f5f4", fontWeight: 700 },
  td: { padding: 2.5 },
  right: { textAlign: "right" },
  bold: { fontWeight: 700 },
  red: { color: "#b91c1c" },
  green: { color: "#047857" },
  two: { flexDirection: "row", gap: 12 },
  col: { flex: 1 },
  kv: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 1.5, borderBottomWidth: 0.5, borderColor: "#f5f5f4" },
  signs: { flexDirection: "row", gap: 24, marginTop: 28 },
  sign: { flex: 1, borderTopWidth: 0.5, borderColor: "#78716c", paddingTop: 3 },
  foot: { position: "absolute", bottom: 12, left: 24, right: 24, flexDirection: "row", justifyContent: "space-between", color: "#a8a29e", fontSize: 7 },
});

// Invoice table columns: [label key or text, width, right-aligned]
const COLS: [string, number, boolean][] = [
  ["invoiceNo", 60, false],
  ["customer", 0, false], // flexible
  ["invTotalShort", 48, true],
  ["returnsShort", 44, true],
  ["cnShort", 40, true],
  ["netDue", 48, true],
  ["m_cash", 46, true],
  ["m_paynow", 46, true],
  ["m_transfer", 48, true],
  ["m_cheque", 46, true],
  ["owe", 44, true],
  ["refShort", 70, false],
];
const colStyle = (w: number, right: boolean) => [s.td, w ? { width: w } : { flex: 1 }, ...(right ? [s.right] : [])];

function ReportDoc({ r }: { r: DayReport }) {
  const closed = r.locked || !!r.submittedAt;
  const nonCash = r.tot.paynow + r.tot.transfer + r.tot.cheque;
  const generated = fmtDT(new Date().toISOString(), "en");
  return (
    <Document title={`CHS ${r.driver} ${r.date}`} author="Chuan Hong Seng" language="zh">
      <Page size="A4" orientation="landscape" style={s.page}>
        <View style={s.head}>
          <View>
            <Text style={s.company}>CHUAN HONG SENG PTE LTD</Text>
            <Text style={s.title}>{L("dailyReport")}</Text>
          </View>
          <View style={{ alignItems: "flex-end" }}>
            <Text style={s.title}>
              {r.code ? `${r.code} · ` : ""}
              {r.driver} · {r.date}
            </Text>
            <Text style={s.muted}>
              {closed ? L("submittedAt", r.submittedAt ? fmtDT(r.submittedAt, "en") : "") : L("eodNotYet")}
            </Text>
            {r.amended && <Text style={s.badge}>✎ {L("amendedByAdmin")}</Text>}
          </View>
        </View>
        {!closed && <Text style={s.warn}>{L("notSubmitted")}</Text>}

        <View style={s.stats}>
          <Stat label={L("delivered")} value={`${r.rows.length}/${r.rows.length + r.pending.length}`} />
          <Stat label={L("m_cash")} value={money(r.tot.cash)} />
          <Stat label={L("nonCash")} value={money(nonCash)} />
          <Stat label={L("owe")} value={money(r.tot.owe)} />
          <Stat label={L("returnsShort")} value={String(r.returns.length)} />
        </View>

        <View style={s.table}>
          <View style={[s.tr, s.th]} fixed>
            {COLS.map(([k, w, right]) => (
              <Text key={k} style={colStyle(w, right)}>
                {L(k)}
              </Text>
            ))}
          </View>
          {r.rows.map((x) => (
            <View key={x.no} style={s.tr} wrap={false}>
              <Text style={colStyle(60, false)}>
                {x.no}
                {x.amended ? " ✎" : ""}
              </Text>
              <Text style={colStyle(0, false)}>{x.customer}</Text>
              <Text style={colStyle(48, true)}>{money(x.total)}</Text>
              <Text style={colStyle(44, true)}>{cell(x.returns)}</Text>
              <Text style={colStyle(40, true)}>{cell(x.cn)}</Text>
              <Text style={[...colStyle(48, true), s.bold]}>{money(x.due)}</Text>
              <Text style={colStyle(46, true)}>{cell(x.cash)}</Text>
              <Text style={colStyle(46, true)}>{cell(x.paynow)}</Text>
              <Text style={colStyle(48, true)}>{cell(x.transfer)}</Text>
              <Text style={colStyle(46, true)}>{cell(x.cheque)}</Text>
              <Text style={[...colStyle(44, true), ...(x.owe ? [s.red] : [])]}>{cell(x.owe)}</Text>
              <Text style={colStyle(70, false)}>{[x.cnNos, x.refs].filter(Boolean).join(" · ")}</Text>
            </View>
          ))}
          <View style={[s.tr, s.th]} wrap={false}>
            <Text style={colStyle(60, false)}>{L("total")}</Text>
            <Text style={colStyle(0, false)} />
            <Text style={colStyle(48, true)}>{money(r.tot.total)}</Text>
            <Text style={colStyle(44, true)}>{cell(r.tot.returns)}</Text>
            <Text style={colStyle(40, true)}>{cell(r.tot.cn)}</Text>
            <Text style={colStyle(48, true)}>{money(r.tot.due)}</Text>
            <Text style={colStyle(46, true)}>{money(r.tot.cash)}</Text>
            <Text style={colStyle(46, true)}>{cell(r.tot.paynow)}</Text>
            <Text style={colStyle(48, true)}>{cell(r.tot.transfer)}</Text>
            <Text style={colStyle(46, true)}>{cell(r.tot.cheque)}</Text>
            <Text style={colStyle(44, true)}>{cell(r.tot.owe)}</Text>
            <Text style={colStyle(70, false)} />
          </View>
        </View>

        <View style={s.two} wrap={false}>
          <View style={s.col}>
            <Text style={s.h}>{L("cashCount")}</Text>
            {r.input ? (
              <>
                {DENOMS.filter((d) => r.input!.denoms[d.k]).map((d) => (
                  <View key={d.k} style={s.kv}>
                    <Text>
                      {d.label} × {r.input!.denoms[d.k]}
                    </Text>
                    <Text>{money(d.v * r.input!.denoms[d.k])}</Text>
                  </View>
                ))}
                <View style={s.kv}>
                  <Text style={s.bold}>{L("countedTotal")}</Text>
                  <Text style={s.bold}>{money(r.counted ?? 0)}</Text>
                </View>
              </>
            ) : (
              <Text style={s.muted}>{L("eodNotYet")}</Text>
            )}
          </View>

          <View style={s.col}>
            <Text style={s.h}>{L("reconcile")}</Text>
            {r.input ? (
              <>
                <KV k={L("countedTotal")} v={money(r.counted ?? 0)} />
                <KV k={L("lessFloat")} v={money(r.float)} />
                <KV k={L("cashCounted")} v={money(r.net ?? 0)} bold />
                <KV k={L("cashCollected")} v={money(r.tot.cash)} />
                <KV k={L("lessExpenses")} v={money(r.exp ?? 0)} />
                <KV k={L("expectedCash")} v={money(r.expected ?? 0)} bold />
                <Text style={[s.bold, { marginTop: 3 }, ...(r.diff ? [s.red] : [s.green])]}>
                  {r.diff === 0 ? `✓ ${L("tally")}` : (r.diff ?? 0) > 0 ? L("over", money(r.diff ?? 0)) : L("short", money(-(r.diff ?? 0)))}
                </Text>
                {r.input.reason ? (
                  <Text style={{ marginTop: 2 }}>
                    {L("reasonLabel")}: {r.input.reason}
                  </Text>
                ) : null}
              </>
            ) : (
              <Text style={s.muted}>{L("eodNotYet")}</Text>
            )}
          </View>

          <View style={s.col}>
            <Text style={s.h}>{L("expenses")}</Text>
            {r.input?.expenses.length ? (
              r.input.expenses.map((e, i) => <KV key={i} k={e.desc} v={money(e.amount)} />)
            ) : (
              <Text style={s.muted}>-</Text>
            )}
            {r.pending.length > 0 && (
              <>
                <Text style={s.h}>{L("notDelivered")}</Text>
                {r.pending.map((p) => (
                  <KV key={p.no} k={`${p.no} ${p.customer}`} v={money(p.total)} />
                ))}
              </>
            )}
          </View>
        </View>

        {r.returns.length > 0 && (
          <View>
            <Text style={s.h}>{L("returnsList")}</Text>
            <View style={s.table}>
              <View style={[s.tr, s.th]}>
                <Text style={colStyle(60, false)}>{L("invoiceNo")}</Text>
                <Text style={colStyle(150, false)}>{L("customer")}</Text>
                <Text style={colStyle(0, false)}>{L("item")}</Text>
                <Text style={colStyle(60, true)}>{L("qty")}</Text>
                <Text style={colStyle(150, false)}>{L("reason")}</Text>
              </View>
              {r.returns.map((x) => (
                <View key={x.key} style={s.tr} wrap={false}>
                  <Text style={colStyle(60, false)}>{x.invoice}</Text>
                  <Text style={colStyle(150, false)}>{x.customer}</Text>
                  <Text style={colStyle(0, false)}>
                    {x.code} {x.d1} {x.d2}
                  </Text>
                  <Text style={colStyle(60, true)}>
                    {fmtQty(x.qty)} {x.uom}
                  </Text>
                  <Text style={colStyle(150, false)}>
                    {L("reason_" + x.reason)}
                    {x.note ? ` · ${x.note}` : ""}
                  </Text>
                </View>
              ))}
            </View>
          </View>
        )}

        <View style={s.signs} wrap={false}>
          <Text style={s.sign}>{L("driver")}</Text>
          <Text style={s.sign}>{L("checkedBy")}</Text>
        </View>

        <View style={s.foot} fixed>
          <Text>CHS Driver · {generated}</Text>
          <Text render={({ pageNumber, totalPages }) => `${pageNumber} / ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={s.stat}>
      <Text style={s.statV}>{value}</Text>
      <Text style={s.muted}>{label}</Text>
    </View>
  );
}

function KV({ k, v, bold }: { k: string; v: string; bold?: boolean }) {
  return (
    <View style={s.kv}>
      <Text style={bold ? s.bold : undefined}>{k}</Text>
      <Text style={bold ? s.bold : undefined}>{v}</Text>
    </View>
  );
}

export async function reportPdf(r: DayReport): Promise<Buffer> {
  registerFonts();
  return renderToBuffer(<ReportDoc r={r} />);
}
