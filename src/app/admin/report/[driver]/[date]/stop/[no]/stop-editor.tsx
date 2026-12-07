"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState } from "react";
import { useLang } from "@/components/lang";
import { Photo } from "@/components/work-ui";
import { fmtQty, money, r2 } from "@/lib/format";
import { calc, METHODS, REASONS, type Method, type Payment, type Reason, type StopData } from "@/lib/stop";
import type { CreditNote, Invoice } from "@/lib/types";
import { amendStop, type AdminState } from "@/app/admin/actions";

/** Admin edits what the driver recorded for one delivery. A note is required; old and new values are logged. */
export function StopEditor({
  driver,
  date,
  inv,
  stop,
  creditNotes,
}: {
  driver: string;
  date: string;
  inv: Invoice;
  stop: StopData;
  creditNotes: CreditNote[];
}) {
  const { t } = useLang();
  const router = useRouter();
  const [st, setSt] = useState<StopData>(stop);
  const [state, action, pending] = useActionState<AdminState, FormData>(amendStop, null);
  const back = `/admin/report/${encodeURIComponent(driver)}/${date}`;
  const c = calc(inv, st);

  useEffect(() => {
    if (state?.ok) router.push(back);
  }, [state, router, back]);

  const setRej = (id: string, qty: number, reason?: Reason) =>
    setSt((s) => {
      const rejections = { ...s.rejections };
      if (qty > 0) rejections[id] = { ...{ photo: null, note: "" }, ...rejections[id], qty, reason: reason ?? rejections[id]?.reason ?? "other" };
      else delete rejections[id];
      return { ...s, rejections };
    });
  const setPay = (i: number, p: Partial<Payment>) =>
    setSt((s) => ({ ...s, payments: s.payments.map((x, j) => (j === i ? { ...x, ...p } : x)) }));
  const cnUsed = new Map(st.cn.map((x) => [x.no, x.amount]));
  const toggleCn = (cn: CreditNote, on: boolean) =>
    setSt((s) => ({
      ...s,
      cn: on ? [...s.cn.filter((x) => x.no !== cn.no), { no: cn.no, amount: cn.unapplied }] : s.cn.filter((x) => x.no !== cn.no),
    }));
  // Credit notes already on this stop that are no longer in the unapplied list still show, so they can be removed.
  const cnRows = [
    ...creditNotes,
    ...st.cn
      .filter((x) => !creditNotes.some((n) => n.no === x.no))
      .map((x) => ({ no: x.no, unapplied: x.amount, reason: "", kind: "return" as const, customerCode: "", date: "", lines: [] })),
  ];

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-3 p-3 pb-10">
      <div className="card">
        <div className="hint">
          {driver} · {date}
        </div>
        <div className="text-lg font-bold">
          {inv.no} · {inv.customerName}
        </div>
        <div className="hint">
          {t("invTotal")}: {money(inv.total)}
        </div>
      </div>

      <section className="card flex flex-col gap-2">
        <h3 className="font-semibold">{t("reject")}</h3>
        {inv.lines.map((l) => {
          const r = st.rejections[l.id];
          return (
            <div key={l.id} className="flex flex-wrap items-center gap-2 border-b border-stone-100 pb-2 text-sm last:border-0">
              <div className="min-w-0 flex-1">
                <b>{l.d1}</b> {l.d2}
                <div className="hint">
                  {l.code} · {fmtQty(l.qty)} {l.uom}
                </div>
              </div>
              <input
                className="input h-9 w-20"
                type="number"
                min={0}
                max={l.qty}
                step="any"
                value={r?.qty ?? ""}
                placeholder="0"
                onChange={(e) => setRej(l.id, Math.min(l.qty, Math.max(0, Number(e.target.value) || 0)))}
              />
              {r && (
                <select className="input h-9 w-32" value={r.reason} onChange={(e) => setRej(l.id, r.qty, e.target.value as Reason)}>
                  {REASONS.map((x) => (
                    <option key={x} value={x}>
                      {t("reason_" + x)}
                    </option>
                  ))}
                </select>
              )}
              {r?.photo && <Photo refId={r.photo} className="size-9 rounded object-cover" />}
            </div>
          );
        })}
      </section>

      {cnRows.length > 0 && (
        <section className="card flex flex-col gap-2">
          <h3 className="font-semibold">{t("creditNotes")}</h3>
          {cnRows.map((n) => (
            <label key={n.no} className="flex items-center gap-2 text-sm">
              <input type="checkbox" className="size-5" checked={cnUsed.has(n.no)} onChange={(e) => toggleCn(n, e.target.checked)} />
              <span className="flex-1">
                {n.no} {n.reason && <span className="hint">· {n.reason}</span>}
              </span>
              {cnUsed.has(n.no) ? (
                <input
                  className="input h-9 w-28"
                  type="number"
                  step="0.01"
                  min={0}
                  value={cnUsed.get(n.no)}
                  onChange={(e) =>
                    setSt((s) => ({
                      ...s,
                      cn: s.cn.map((x) => (x.no === n.no ? { ...x, amount: r2(Math.max(0, Number(e.target.value) || 0)) } : x)),
                    }))
                  }
                />
              ) : (
                <b>{money(n.unapplied)}</b>
              )}
            </label>
          ))}
        </section>
      )}

      <section className="card flex flex-col gap-2">
        <h3 className="font-semibold">{t("payment")}</h3>
        {st.payments.map((p, i) => (
          <div key={i} className="flex flex-wrap items-center gap-2 text-sm">
            <select className="input h-9 w-36" value={p.method} onChange={(e) => setPay(i, { method: e.target.value as Method })}>
              {METHODS.map((m) => (
                <option key={m} value={m}>
                  {t("m_" + m)}
                </option>
              ))}
            </select>
            <input
              className="input h-9 w-28"
              type="number"
              step="0.01"
              min={0}
              value={p.amount}
              onChange={(e) => setPay(i, { amount: r2(Math.max(0, Number(e.target.value) || 0)) })}
            />
            {p.method !== "cash" && (
              <input
                className="input h-9 w-36"
                placeholder={p.method === "cheque" ? t("chequeNo") : t("refShort")}
                value={p.ref}
                onChange={(e) => setPay(i, { ref: e.target.value })}
              />
            )}
            {p.photo && <Photo refId={p.photo} className="size-9 rounded object-cover" />}
            <button
              type="button"
              className="btn h-9 px-3 text-sm"
              onClick={() => setSt((s) => ({ ...s, payments: s.payments.filter((_, j) => j !== i) }))}
            >
              ✕
            </button>
          </div>
        ))}
        <button
          type="button"
          className="btn self-start"
          onClick={() =>
            setSt((s) => ({ ...s, payments: [...s.payments, { method: "cash", amount: c.owe, ref: "", photo: null, at: new Date().toISOString() }] }))
          }
        >
          + {t("addPayment")}
        </button>
      </section>

      <section className="card grid grid-cols-2 gap-1 text-sm sm:grid-cols-3">
        <span>
          {t("lessReturns")}: <b>{money(c.returns)}</b>
        </span>
        <span>
          {t("lessCN")}: <b>{money(c.cn)}</b>
        </span>
        <span>
          {t("amountDue")}: <b>{money(c.due)}</b>
        </span>
        <span>
          {t("paid")}: <b>{money(c.paid)}</b>
        </span>
        <span className={c.owe ? "font-semibold text-red-700" : "text-emerald-700"}>
          {t("balanceOwe")}: {money(c.owe)}
        </span>
        {st.signature && (
          <span className="flex items-center gap-1">
            {t("signature")} <Photo refId={st.signature} className="h-9 w-20 rounded bg-white object-contain ring-1 ring-stone-200" />
          </span>
        )}
      </section>

      <form action={action} className="card flex flex-col gap-3">
        <input type="hidden" name="driver" value={driver} />
        <input type="hidden" name="invoice" value={inv.no} />
        <input type="hidden" name="data" value={JSON.stringify(st)} />
        <label className="flex items-center gap-2 text-sm font-medium">
          <input
            type="checkbox"
            className="size-5"
            checked={st.status === "done"}
            onChange={(e) => setSt((s) => ({ ...s, status: e.target.checked ? "done" : "open" }))}
          />
          {t("deliveryDone")}
        </label>
        <label className="field">
          {t("amendNote")}
          <textarea className="input min-h-20 py-2" name="note" required maxLength={500} />
        </label>
        {state?.error && <p className="rounded-xl bg-brand-soft px-3 py-2 text-sm font-medium text-brand">{t(state.error)}</p>}
        <button className="btn btn-primary" disabled={pending}>
          {pending ? t("saving") : t("saveAmend")}
        </button>
      </form>
    </main>
  );
}
