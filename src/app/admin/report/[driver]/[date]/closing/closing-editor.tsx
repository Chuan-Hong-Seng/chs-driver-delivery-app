"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState } from "react";
import { amendEod, type AdminState } from "@/app/admin/actions";
import { useLang } from "@/components/lang";
import { Photo } from "@/components/work-ui";
import { money, r2 } from "@/lib/format";
import { cashCheck, DENOMS, type EodInput } from "@/lib/stop";

/** Admin corrects a driver's closing: note/coin count, expenses, remarks and float. */
export function ClosingEditor({
  driver,
  date,
  input,
  float: float0,
  cash,
}: {
  driver: string;
  date: string;
  input: EodInput;
  float: number;
  cash: number;
}) {
  const { t } = useLang();
  const router = useRouter();
  const [d, setD] = useState<EodInput>(input);
  const [float, setFloat] = useState(float0);
  const [state, action, pending] = useActionState<AdminState, FormData>(amendEod, null);
  const back = `/admin/report/${encodeURIComponent(driver)}/${date}`;
  const k = cashCheck(d, cash, float);

  useEffect(() => {
    if (state?.ok) router.push(back);
  }, [state, router, back]);

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-3 p-3 pb-10">
      <div className="card">
        <div className="text-lg font-bold">
          {driver} · {date}
        </div>
        <div className="hint">
          {t("cashCollected")}: {money(cash)}
        </div>
      </div>

      <section className="card">
        <h3 className="mb-2 font-semibold">{t("cashCount")}</h3>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {DENOMS.map((x) => (
            <label key={x.k} className="field">
              {x.label}
              <input
                className="input h-9"
                type="number"
                min={0}
                step={1}
                value={d.denoms[x.k] || ""}
                placeholder="0"
                onChange={(e) =>
                  setD((s) => ({ ...s, denoms: { ...s.denoms, [x.k]: Math.max(0, Math.floor(Number(e.target.value) || 0)) } }))
                }
              />
            </label>
          ))}
        </div>
      </section>

      <section className="card flex flex-col gap-2">
        <h3 className="font-semibold">{t("expenses")}</h3>
        {d.expenses.map((e, i) => (
          <div key={i} className="flex flex-wrap items-center gap-2">
            <input
              className="input h-9 min-w-0 flex-1"
              value={e.desc}
              onChange={(ev) => setD((s) => ({ ...s, expenses: s.expenses.map((x, j) => (j === i ? { ...x, desc: ev.target.value } : x)) }))}
            />
            <input
              className="input h-9 w-28"
              type="number"
              step="0.01"
              min={0}
              value={e.amount}
              onChange={(ev) =>
                setD((s) => ({
                  ...s,
                  expenses: s.expenses.map((x, j) => (j === i ? { ...x, amount: r2(Math.max(0, Number(ev.target.value) || 0)) } : x)),
                }))
              }
            />
            {e.photo && <Photo refId={e.photo} className="size-9 rounded object-cover" />}
            <button
              type="button"
              className="btn h-9 px-3 text-sm"
              onClick={() => setD((s) => ({ ...s, expenses: s.expenses.filter((_, j) => j !== i) }))}
            >
              ✕
            </button>
          </div>
        ))}
        <button
          type="button"
          className="btn self-start"
          onClick={() => setD((s) => ({ ...s, expenses: [...s.expenses, { desc: "", amount: 0, photo: null }] }))}
        >
          + {t("addExpense")}
        </button>
      </section>

      <section className="card flex flex-col gap-1 text-sm">
        <h3 className="mb-1 font-semibold">{t("reconcile")}</h3>
        <label className="field">
          {t("floatAmount")}
          <input
            className="input h-9 w-40"
            type="number"
            step="0.01"
            min={0}
            value={float}
            onChange={(e) => setFloat(r2(Math.max(0, Number(e.target.value) || 0)))}
          />
        </label>
        <Row label={t("countedTotal")} v={money(k.counted)} />
        <Row label={t("cashCounted")} v={money(k.net)} />
        <Row label={t("lessExpenses")} v={money(k.exp)} />
        <Row label={t("expectedCash")} v={money(k.expected)} />
        <div className={`font-semibold ${k.diff ? "text-red-700" : "text-emerald-700"}`}>
          {k.diff === 0 ? "✓ " + t("tally") : k.diff > 0 ? t("over", money(k.diff)) : t("short", money(-k.diff))}
        </div>
        <label className="field mt-2">
          {t("diffReason")}
          <textarea className="input min-h-16 py-2" value={d.reason} onChange={(e) => setD((s) => ({ ...s, reason: e.target.value }))} />
        </label>
      </section>

      <form action={action} className="card flex flex-col gap-3">
        <input type="hidden" name="driver" value={driver} />
        <input type="hidden" name="date" value={date} />
        <input type="hidden" name="data" value={JSON.stringify(d)} />
        <input type="hidden" name="float" value={float} />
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

function Row({ label, v }: { label: string; v: string }) {
  return (
    <div className="flex justify-between">
      <span>{label}</span>
      <b>{v}</b>
    </div>
  );
}
