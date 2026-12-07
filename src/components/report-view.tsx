"use client";

import { useLang } from "@/components/lang";
import { Photo } from "@/components/work-ui";
import { fmtDT, fmtQty, money } from "@/lib/format";
import { DENOMS, type DayReport } from "@/lib/stop";

/** One driver's day: invoices and collections, cash count, reconciliation, returns, undelivered. */
export function ReportView({ r, editHref }: { r: DayReport; editHref?: (invoiceNo: string) => string }) {
  const { t, lang } = useLang();
  const cell = (v: number) => (v ? money(v) : "");
  const closed = r.locked || !!r.submittedAt;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <div className="text-xs uppercase tracking-wide text-stone-500">每日收款报告 · Daily collection report</div>
          <div className="text-xl font-bold">
            {r.code ? `${r.code} · ` : ""}
            {r.driver} · {r.date}
          </div>
        </div>
        <div className="flex flex-wrap gap-1">
          {closed ? (
            <span className="badge bg-emerald-100 text-emerald-800">{t("eodDone")}</span>
          ) : (
            <span className="badge bg-amber-100 text-amber-800">{t("eodNotYet")}</span>
          )}
          {r.amended && <span className="badge bg-violet-100 text-violet-800">✎ {t("amendedByAdmin")}</span>}
        </div>
      </div>
      {!closed && <p className="rounded-xl bg-amber-100 px-3 py-2 text-sm font-medium text-amber-900">{t("notSubmitted")}</p>}

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        <Stat label={t("delivered")} value={`${r.rows.length}/${r.rows.length + r.pending.length}`} />
        <Stat label={t("m_cash")} value={money(r.tot.cash)} />
        <Stat label="PayNow / " value={money(r.tot.paynow + r.tot.transfer)} labelKey="m_transfer" />
        <Stat label={t("m_cheque")} value={money(r.tot.cheque)} />
        <Stat label={t("owe")} value={money(r.tot.owe)} tone={r.tot.owe ? "text-red-700" : ""} />
      </div>

      <div className="overflow-x-auto rounded-2xl bg-white ring-1 ring-stone-200">
        <table className="w-full min-w-[56rem] text-sm">
          <thead className="bg-stone-50 text-left text-xs text-stone-500">
            <tr>
              <th className="p-2">{t("invoiceNo")}</th>
              <th className="p-2">{t("customer")}</th>
              <th className="p-2 text-right">{t("invTotalShort")}</th>
              <th className="p-2 text-right">{t("returnsShort")}</th>
              <th className="p-2 text-right">{t("cnShort")}</th>
              <th className="p-2 text-right">{t("netDue")}</th>
              <th className="p-2 text-right">{t("m_cash")}</th>
              <th className="p-2 text-right">PayNow</th>
              <th className="p-2 text-right">{t("m_transfer")}</th>
              <th className="p-2 text-right">{t("m_cheque")}</th>
              <th className="p-2 text-right">{t("owe")}</th>
              <th className="p-2">{t("refShort")}</th>
              {editHref && <th className="p-2" />}
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {r.rows.map((x) => (
              <tr key={x.no}>
                <td className="p-2 font-medium">
                  {x.no}
                  {x.amended && <span className="ml-1 text-violet-700">✎</span>}
                </td>
                <td className="p-2">{x.customer}</td>
                <td className="p-2 text-right">{money(x.total)}</td>
                <td className="p-2 text-right">{cell(x.returns)}</td>
                <td className="p-2 text-right">
                  {cell(x.cn)}
                  {x.cnNos && <div className="text-xs text-stone-500">{x.cnNos}</div>}
                </td>
                <td className="p-2 text-right">{money(x.due)}</td>
                <td className="p-2 text-right">{cell(x.cash)}</td>
                <td className="p-2 text-right">{cell(x.paynow)}</td>
                <td className="p-2 text-right">{cell(x.transfer)}</td>
                <td className="p-2 text-right">{cell(x.cheque)}</td>
                <td className={`p-2 text-right ${x.owe ? "font-semibold text-red-700" : ""}`}>{cell(x.owe)}</td>
                <td className="p-2 text-xs">{x.refs}</td>
                {editHref && (
                  <td className="p-2">
                    <a className="font-semibold text-brand" href={editHref(x.no)}>
                      ✎ {t("edit")}
                    </a>
                  </td>
                )}
              </tr>
            ))}
            {r.rows.length === 0 && (
              <tr>
                <td colSpan={editHref ? 13 : 12} className="p-3 text-center text-stone-400">
                  —
                </td>
              </tr>
            )}
          </tbody>
          <tfoot className="bg-stone-50 font-semibold">
            <tr>
              <td className="p-2" colSpan={2}>
                {t("total")}
              </td>
              <td className="p-2 text-right">{money(r.tot.total)}</td>
              <td className="p-2 text-right">{money(r.tot.returns)}</td>
              <td className="p-2 text-right">{money(r.tot.cn)}</td>
              <td className="p-2 text-right">{money(r.tot.due)}</td>
              <td className="p-2 text-right">{money(r.tot.cash)}</td>
              <td className="p-2 text-right">{money(r.tot.paynow)}</td>
              <td className="p-2 text-right">{money(r.tot.transfer)}</td>
              <td className="p-2 text-right">{money(r.tot.cheque)}</td>
              <td className="p-2 text-right">{money(r.tot.owe)}</td>
              <td className="p-2" colSpan={editHref ? 2 : 1} />
            </tr>
          </tfoot>
        </table>
      </div>

      {closed && r.input && (
        <div className="grid gap-4 md:grid-cols-2">
          <section className="card">
            <h3 className="mb-2 font-semibold">{t("cashCount")}</h3>
            <table className="w-full text-sm">
              <tbody className="divide-y divide-stone-100">
                {DENOMS.filter((d) => r.input!.denoms[d.k]).map((d) => (
                  <tr key={d.k}>
                    <td className="py-1">{d.label}</td>
                    <td className="py-1 text-right">× {r.input!.denoms[d.k]}</td>
                    <td className="py-1 text-right">{money(r.input!.denoms[d.k] * d.v)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="font-semibold">
                <tr>
                  <td className="pt-2" colSpan={2}>
                    {t("countedTotal")}
                  </td>
                  <td className="pt-2 text-right">{money(r.counted ?? 0)}</td>
                </tr>
              </tfoot>
            </table>
          </section>
          <section className="card flex flex-col gap-1 text-sm">
            <h3 className="mb-1 font-semibold">{t("reconcile")}</h3>
            <Line label={t("cashCollected")} value={money(r.tot.cash)} />
            {r.input.expenses.map((e, i) => (
              <div key={i} className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2">
                  {t("lessExpense")}: {e.desc} <Photo refId={e.photo} className="size-8 rounded object-cover" />
                </span>
                <span>-{money(e.amount)}</span>
              </div>
            ))}
            <Line label={t("expectedCash")} value={money(r.expected ?? 0)} strong />
            <Line label={t("countedTotal")} value={money(r.counted ?? 0)} />
            <Line label={t("lessFloat")} value={"-" + money(r.float)} />
            <Line label={t("cashCounted")} value={money(r.net ?? 0)} strong />
            <div
              className={`mt-1 rounded-xl px-3 py-2 text-center font-bold ${r.diff ? "bg-red-100 text-red-800" : "bg-emerald-100 text-emerald-800"}`}
            >
              {!r.diff ? "✓ " + t("tally") : r.diff > 0 ? t("over", money(r.diff)) : t("short", money(-r.diff))}
            </div>
            {r.input.reason && (
              <p className="mt-1">
                <b>{t("reasonLabel")}:</b> {r.input.reason}
              </p>
            )}
          </section>
        </div>
      )}

      {r.returns.length > 0 && (
        <section className="card">
          <h3 className="mb-2 font-semibold">{t("returnsList")}</h3>
          <div className="flex flex-col divide-y divide-stone-100 text-sm">
            {r.returns.map((x) => (
              <div key={x.key} className="flex items-center gap-3 py-2">
                <Photo refId={x.photo} />
                <div className="min-w-0 flex-1">
                  <div className="font-medium">{x.d1}</div>
                  <div className="text-stone-500">
                    {x.invoice} · {x.customer}
                  </div>
                </div>
                <div className="text-right">
                  <b>
                    {fmtQty(x.qty)} {x.uom}
                  </b>
                  <div className="text-stone-500">
                    {t("reason_" + x.reason)}
                    {x.note ? ` · ${x.note}` : ""}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {r.pending.length > 0 && (
        <section className="card text-sm">
          <h3 className="mb-2 font-semibold">{t("notDelivered")}</h3>
          {r.pending.map((p) => (
            <div key={p.no} className="flex justify-between py-0.5">
              <span>
                {p.no} {p.customer}
              </span>
              <span>{money(p.total)}</span>
            </div>
          ))}
        </section>
      )}

      {r.submittedAt && <p className="hint">{t("submittedAt", fmtDT(r.submittedAt, lang))}</p>}
    </div>
  );
}

function Stat({ label, value, labelKey, tone = "" }: { label: string; value: string; labelKey?: string; tone?: string }) {
  const { t } = useLang();
  return (
    <div className="card flex flex-col items-center px-2 py-3 text-center">
      <b className={`text-lg ${tone}`}>{value}</b>
      <span className="hint">
        {label}
        {labelKey ? t(labelKey) : ""}
      </span>
    </div>
  );
}

function Line({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={`flex justify-between ${strong ? "font-semibold" : ""}`}>
      <span>{label}</span>
      <span>{value}</span>
    </div>
  );
}
