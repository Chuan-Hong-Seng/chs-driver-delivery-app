"use client";

import { useParams } from "next/navigation";
import { useCallback, useState } from "react";
import { useLang } from "@/components/lang";
import { TopBar } from "@/components/top-bar";
import { PayNowQr, Photo, PhotoInput, SignaturePad, SyncChip } from "@/components/work-ui";
import { addrLines, fmt, fmtDT, fmtQty, mapUrl, money, r2, telNo } from "@/lib/format";
import { eodOf, log, putPhoto, saveStop, stopOf } from "@/lib/outbox";
import { calc, METHODS, NEEDS_PHOTO, REASONS, type Method, type Reason, type StopData } from "@/lib/stop";
import type { InvoiceLine } from "@/lib/types";
import { useDriverData } from "@/lib/use-driver-data";
import { useWork } from "@/lib/use-work";
import { Notice } from "../stops-list";

export function StopDetail() {
  const { t, lang } = useLang();
  const { no } = useParams<{ no: string }>();
  const invNo = decodeURIComponent(no);
  const { data, busy } = useDriverData();
  const work = useWork();
  const inv = data?.invoices.find((i) => i.no === invNo);

  const [rejLine, setRejLine] = useState<string | null>(null);
  const [method, setMethod] = useState<Method>("cash");
  const [amount, setAmount] = useState<string | null>(null);
  const [ref, setRef] = useState("");
  const [payPhoto, setPayPhoto] = useState<string | null>(null);
  const [sig, setSig] = useState<string | null>(null);
  const onSig = useCallback((d: string | null) => setSig(d), []);

  if (!inv || !data) {
    return (
      <>
        <TopBar title={invNo} back="/stops" />
        <main className="mx-auto w-full max-w-xl p-3">
          <div className="card py-10 text-center text-stone-500">{busy || !data ? t("refreshing") : t("notFound")}</div>
        </main>
      </>
    );
  }

  const st = stopOf(work, inv.no);
  const eod = eodOf(work, inv.date);
  const locked = !!(eod.submitted || eod.locked);
  const done = st.status === "done";
  const ro = done || locked;
  const c = calc(inv, st);
  const save = (s: StopData) => saveStop(inv.no, s);
  const fresh = (): StopData => structuredClone(stopOf(work, inv.no));

  // Credit notes of this customer, less what other deliveries already use.
  const usedElsewhere = (cnNo: string) =>
    r2(
      data.invoices
        .filter((i) => i.no !== inv.no)
        .reduce((a, i) => a + stopOf(work, i.no).cn.filter((x) => x.no === cnNo).reduce((s, x) => s + x.amount, 0), 0),
    );
  const cns = data.creditNotes
    .filter((x) => x.customerCode === inv.customerCode)
    .map((cn) => {
      const used = st.cn.find((x) => x.no === cn.no);
      const avail = r2(cn.unapplied - usedElsewhere(cn.no));
      return { cn, used, amt: used ? used.amount : avail };
    })
    .filter((x) => x.used || x.amt > 0);

  const payAmount = amount ?? fmt(c.owe).replace(/,/g, "");
  const phone = inv.phone?.trim();

  function addPay() {
    const s = fresh();
    const cc = calc(inv!, s);
    const a = r2(parseFloat(payAmount));
    if (!(a > 0)) return alert(t("badAmount"));
    if (a > cc.owe + 0.001) return alert(t("overpaid"));
    const r = ref.trim();
    if (method === "cheque" && !r) return alert(t("needChequeNo"));
    if (NEEDS_PHOTO[method] && !payPhoto) return alert(t("needScreenshot"));
    s.payments.push({ method, amount: a, ref: r, photo: putPhoto(payPhoto), at: new Date().toISOString() });
    save(s);
    log("payment", { invoice: inv!.no, method, amount: a, ref: r });
    setAmount(null);
    setRef("");
    setPayPhoto(null);
  }

  function complete() {
    const s = fresh();
    const cc = calc(inv!, s);
    if (cc.paid > cc.due + 0.001) return alert(t("overpaid"));
    const signature = s.signature || sig;
    if (cc.owe > 0 && !signature) return alert(t("signRequired"));
    if (cc.owe > 0 && !confirm(t("confirmOwe", money(cc.owe)))) return;
    s.signature = s.signature || putPhoto(sig);
    s.status = "done";
    s.completedAt = new Date().toISOString();
    save(s);
    log("complete", { invoice: inv!.no, customer: inv!.customerName, total: cc.total, returns: cc.returns, cn: cc.cn, due: cc.due, paid: cc.paid, owe: cc.owe });
    setSig(null);
    window.scrollTo(0, 0);
  }

  return (
    <>
      <TopBar title={inv.no} back="/stops" extra={<SyncChip />} />
      <main className="mx-auto flex w-full max-w-xl flex-col gap-3 p-3 pb-10">
        {done && (
          <section className="card flex flex-col gap-2 bg-emerald-50 ring-emerald-200">
            <div className="text-lg font-bold text-emerald-800">✓ {t("completedAt", fmtDT(st.completedAt, lang))}</div>
            {st.amended && <div className="text-sm font-semibold text-violet-700">✎ {t("amendedByAdmin")}</div>}
            {!locked ? (
              <button
                type="button"
                className="self-start text-sm font-semibold text-brand"
                onClick={() => {
                  if (!confirm(t("confirmReopen"))) return;
                  save({ ...fresh(), status: "open" });
                  log("reopen", { invoice: inv.no });
                }}
              >
                ✎ {t("edit")}
              </button>
            ) : (
              <div className="hint">{t("dayLocked")}</div>
            )}
          </section>
        )}

        <section className="card flex flex-col gap-2">
          <div className="text-xl font-bold leading-snug">{inv.customerName}</div>
          <div className="text-stone-700">
            {addrLines(inv).map((l) => (
              <div key={l}>{l}</div>
            ))}
          </div>
          {inv.attention && (
            <div className="hint">
              {t("contact")}: {inv.attention}
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            {phone ? (
              <a className="btn" href={`tel:${telNo(phone)}`} onClick={() => log("call", { invoice: inv.no, phone })}>
                📞 {phone}
              </a>
            ) : (
              <span className="hint self-center">{t("noPhone")}</span>
            )}
            <a className="btn" href={mapUrl(inv)} target="_blank" rel="noopener noreferrer">
              🧭 {t("navigate")}
            </a>
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-stone-500">
            <span>
              {t("invoiceNo")}: <b className="text-stone-800">{inv.no}</b>
            </span>
            <span>{inv.date}</span>
            <span>{inv.terms}</span>
          </div>
          <div className="flex items-center justify-between border-t border-stone-200 pt-2 text-lg">
            <span>{t("invTotal")}</span>
            <b>{money(inv.total)}</b>
          </div>
        </section>

        <h2 className="px-1 pt-1 font-semibold text-stone-600">
          {t("products")} ({inv.lines.length})
        </h2>
        <section className="card divide-y divide-stone-100 p-0">
          {inv.lines.map((l, ix) => {
            const r = st.rejections[l.id];
            return (
              <div key={l.id} className={`flex flex-col gap-2 px-4 py-3 ${r ? "bg-red-50" : ""}`}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-medium leading-snug">
                      <span className="text-stone-400">{ix + 1}.</span> {l.d1}
                    </div>
                    {l.d2 && <div className="mt-0.5 whitespace-pre-line text-sm text-stone-500">{l.d2}</div>}
                    <div className="mt-1 text-sm">
                      <b className="text-base">{fmtQty(l.qty)}</b> {l.uom} <span className="text-stone-400">@ {money(l.price)}</span>
                    </div>
                  </div>
                  <div className="flex flex-none flex-col items-end gap-1">
                    <b>{money(l.sub)}</b>
                    {!ro && !r && rejLine !== l.id && (
                      <button type="button" className="btn h-9 border-red-300 px-3 text-sm text-red-700" onClick={() => setRejLine(l.id)}>
                        ↩ {t("reject")}
                      </button>
                    )}
                  </div>
                </div>
                {r && (
                  <div className="flex flex-wrap items-center gap-2 text-sm text-red-800">
                    ↩ {t("returnedQty")}: <b>
                      {fmtQty(r.qty)} {l.uom}
                    </b>{" "}
                    · {t("reason_" + r.reason)}
                    {r.note ? ` · ${r.note}` : ""}
                    <Photo refId={r.photo} />
                    {!ro && (
                      <button
                        type="button"
                        className="font-semibold text-brand"
                        onClick={() => {
                          const s = fresh();
                          delete s.rejections[l.id];
                          save(s);
                          log("unreject", { invoice: inv.no, item: l.code, qty: r.qty });
                        }}
                      >
                        {t("undo")}
                      </button>
                    )}
                  </div>
                )}
                {rejLine === l.id && (
                  <RejectForm
                    line={l}
                    onCancel={() => setRejLine(null)}
                    onSave={(qty, reason, note, photo) => {
                      const s = fresh();
                      s.rejections[l.id] = { qty, reason, note, photo: putPhoto(photo), at: new Date().toISOString() };
                      save(s);
                      log("reject", { invoice: inv.no, item: l.code, desc: l.d1, qty, uom: l.uom, reason });
                      setRejLine(null);
                    }}
                  />
                )}
              </div>
            );
          })}
        </section>

        {cns.length > 0 && (
          <>
            <h2 className="px-1 pt-1 font-semibold text-stone-600">{t("creditNotes")}</h2>
            <section className="card divide-y divide-stone-100 p-0">
              {cns.map(({ cn, used, amt }) => (
                <label key={cn.no} className={`flex items-start gap-3 px-4 py-3 ${used ? "bg-sky-50" : ""}`}>
                  <input
                    type="checkbox"
                    className="mt-1 size-5 accent-brand"
                    checked={!!used}
                    disabled={ro}
                    onChange={(e) => {
                      const s = fresh();
                      s.cn = s.cn.filter((x) => x.no !== cn.no);
                      if (e.target.checked) s.cn.push({ no: cn.no, amount: amt });
                      save(s);
                      log(e.target.checked ? "cnApply" : "cnRemove", { invoice: inv.no, cn: cn.no, amount: amt });
                    }}
                  />
                  <div className="min-w-0 flex-1">
                    <b>{cn.no}</b>{" "}
                    <span className={`badge ${cn.kind === "return" ? "bg-sky-100 text-sky-800" : "bg-violet-100 text-violet-800"}`}>
                      {t(cn.kind === "return" ? "cnReturn" : "cnDiscount")}
                    </span>
                    <div className="hint">
                      {cn.date} · {cn.reason}
                    </div>
                    {cn.lines.map((l, i) => (
                      <div key={i} className="text-sm">
                        {l.d1}
                        {l.code ? ` × ${fmtQty(l.qty)} ${l.uom}` : ""} = {money(l.sub)}
                      </div>
                    ))}
                  </div>
                  <b className="flex-none">-{money(amt)}</b>
                </label>
              ))}
              <p className="hint px-4 py-2">{t("cnHint")}</p>
            </section>
          </>
        )}

        <h2 className="px-1 pt-1 font-semibold text-stone-600">{t("payment")}</h2>
        <section className="card flex flex-col gap-2">
          <Row label={t("invTotal")} value={money(c.total)} />
          {c.returns > 0 && <Row label={t("lessReturns")} value={"-" + money(c.returns)} />}
          {c.cn > 0 && <Row label={t("lessCN")} value={"-" + money(c.cn)} />}
          <Row label={t("amountDue")} value={money(c.due)} big />
          {st.payments.length > 0 && (
            <div className="flex flex-col gap-1 border-y border-stone-100 py-2">
              {st.payments.map((p, ix) => (
                <div key={ix} className="flex items-center gap-2 text-sm">
                  <span className="badge bg-stone-100 text-stone-700">{t("m_" + p.method)}</span>
                  <b>{money(p.amount)}</b>
                  {p.ref && <span className="text-stone-500">{p.ref}</span>}
                  <Photo refId={p.photo} className="size-9 rounded object-cover" />
                  {!ro && (
                    <button
                      type="button"
                      className="ml-auto font-bold text-brand"
                      aria-label={t("undo")}
                      onClick={() => {
                        const s = fresh();
                        const [x] = s.payments.splice(ix, 1);
                        save(s);
                        log("paymentRemove", { invoice: inv.no, method: x.method, amount: x.amount });
                      }}
                    >
                      ✕
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
          <Row
            label={c.owe > 0 ? t("balanceOwe") : t("fullyPaid")}
            value={money(c.owe)}
            big
            tone={c.owe > 0 ? "text-red-700" : "text-emerald-700"}
          />

          {!ro && c.owe > 0 && (
            <div className="mt-1 flex flex-col gap-3 rounded-xl bg-stone-50 p-3">
              <div className="grid grid-cols-4 gap-1 rounded-xl bg-stone-200 p-1">
                {METHODS.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => {
                      setMethod(m);
                      setRef("");
                      setPayPhoto(null);
                      if (m === "paynow") log("paynowQr", { invoice: inv.no });
                    }}
                    className={`rounded-lg py-2 text-sm font-semibold ${method === m ? "bg-white text-brand shadow-sm" : "text-stone-600"}`}
                  >
                    {t("m_" + m)}
                  </button>
                ))}
              </div>
              <label className="field">
                {t("amount")}
                <input className="input" type="number" inputMode="decimal" step="0.01" min="0" value={payAmount} onChange={(e) => setAmount(e.target.value)} />
              </label>
              {method === "paynow" && <PayNowQr amount={parseFloat(payAmount) || 0} invNo={inv.no} />}
              {method !== "cash" && (
                <label className="field">
                  {method === "cheque" ? t("chequeNo") : t("refNo")}
                  <input className="input" value={ref} onChange={(e) => setRef(e.target.value)} />
                </label>
              )}
              {method !== "cash" && (
                <PhotoInput
                  label={NEEDS_PHOTO[method] ? t("screenshotRequired") : t("chequePhoto")}
                  value={payPhoto}
                  onChange={setPayPhoto}
                  camera={method === "cheque"}
                />
              )}
              <button type="button" className="btn btn-primary" onClick={addPay}>
                + {t("addPayment")}
              </button>
            </div>
          )}
        </section>

        <h2 className="px-1 pt-1 font-semibold text-stone-600">{t("signature")}</h2>
        <section className="card flex flex-col gap-2">
          {st.signature ? (
            <>
              <Photo refId={st.signature} className="h-32 w-full rounded-lg bg-white object-contain" />
              {!ro && (
                <button type="button" className="self-start text-sm font-semibold text-brand" onClick={() => save({ ...fresh(), signature: null })}>
                  {t("resign")}
                </button>
              )}
            </>
          ) : !ro ? (
            <>
              <SignaturePad onChange={onSig} />
              <span className="hint">{t(c.owe > 0 ? "signRequiredHint" : "signHint")}</span>
            </>
          ) : (
            <span className="hint">{t("noSignature")}</span>
          )}
        </section>

        {!ro && (
          <button type="button" className="btn btn-primary btn-big" onClick={complete}>
            ✓ {c.owe > 0 ? t("completeOwe", money(c.owe)) : t("complete")}
          </button>
        )}
        {locked && !done && <Notice tone="warn">{t("dayLocked")}</Notice>}
      </main>
    </>
  );
}

function Row({ label, value, big, tone = "" }: { label: string; value: string; big?: boolean; tone?: string }) {
  return (
    <div className={`flex items-center justify-between ${big ? "text-lg" : ""} ${tone}`}>
      <span>{label}</span>
      <b>{value}</b>
    </div>
  );
}

function RejectForm({
  line,
  onCancel,
  onSave,
}: {
  line: InvoiceLine;
  onCancel: () => void;
  onSave: (qty: number, reason: Reason, note: string, photo: string) => void;
}) {
  const { t } = useLang();
  const [qty, setQty] = useState(String(line.qty));
  const [reason, setReason] = useState<Reason | "">("");
  const [note, setNote] = useState("");
  const [photo, setPhoto] = useState<string | null>(null);
  return (
    <div className="flex flex-col gap-3 rounded-xl bg-red-50 p-3 ring-1 ring-red-200">
      {/不能退/.test(line.d1) && <Notice tone="warn">⚠ {t("nonReturnable")}</Notice>}
      <label className="field">
        {t("rejectQty")} ({t("max")} {fmtQty(line.qty)} {line.uom})
        <input className="input" type="number" inputMode="decimal" min="0" max={line.qty} step="any" value={qty} onChange={(e) => setQty(e.target.value)} />
      </label>
      <label className="field">
        {t("reason")}
        <select className="input" value={reason} onChange={(e) => setReason(e.target.value as Reason)}>
          <option value="">—</option>
          {REASONS.map((r) => (
            <option key={r} value={r}>
              {t("reason_" + r)}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        {t("note")}
        <input className="input" value={note} onChange={(e) => setNote(e.target.value)} />
      </label>
      <PhotoInput label={t("photoRequired")} value={photo} onChange={setPhoto} />
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className="btn" onClick={onCancel}>
          {t("cancel")}
        </button>
        <button
          type="button"
          className="btn border-red-600 bg-red-600 text-white"
          onClick={() => {
            const q = parseFloat(qty);
            if (!(q > 0) || q > line.qty) return alert(t("badQty"));
            if (!reason) return alert(t("needReason"));
            if (!photo) return alert(t("needPhoto"));
            onSave(q, reason, note.trim(), photo);
          }}
        >
          {t("saveReturn")}
        </button>
      </div>
    </div>
  );
}
