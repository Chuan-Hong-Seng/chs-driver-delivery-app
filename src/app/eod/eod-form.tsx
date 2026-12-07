"use client";

import { useState } from "react";
import { useLang } from "@/components/lang";
import { ReportView } from "@/components/report-view";
import { TopBar } from "@/components/top-bar";
import { Photo, PhotoInput, SyncChip } from "@/components/work-ui";
import { money, r2 } from "@/lib/format";
import { eodOf, log, putPhoto, saveEodDraft, stopOf, submitEod } from "@/lib/outbox";
import { cashCheck, DENOMS, summarizeDay, type DayReport, type EodInput } from "@/lib/stop";
import { useDriverData } from "@/lib/use-driver-data";
import { useOnline, useWork } from "@/lib/use-work";
import { Notice } from "../stops/stops-list";

export function EodForm() {
  const { t } = useLang();
  const { data, busy } = useDriverData();
  const work = useWork();
  const online = useOnline();
  const [desc, setDesc] = useState("");
  const [amt, setAmt] = useState("");
  const [photo, setPhoto] = useState<string | null>(null);

  if (!data) {
    return (
      <>
        <TopBar title={t("endOfDay")} back="/stops" />
        <main className="mx-auto w-full max-w-xl p-3">
          <div className="card py-10 text-center text-stone-500">{busy ? t("refreshing") : t("tapRefresh")}</div>
        </main>
      </>
    );
  }

  const date = data.dates[0];
  const invoices = data.invoices.filter((i) => i.date === date);
  const stops = Object.fromEntries(invoices.map((i) => [i.no, stopOf(work, i.no)]));
  const summary = summarizeDay(invoices, stops);
  const eod = eodOf(work, date);
  const float = eod.float ?? data.float;
  const draft = eod.draft;
  const k = cashCheck(draft, summary.tot.cash, float);
  const setDraft = (d: EodInput) => saveEodDraft(date, d);

  // ----- already closed: show the report and the PDF -----
  if (eod.submitted) {
    const report: DayReport = eod.report ?? {
      ...summary,
      ...k,
      driver: data.me.username,
      code: data.me.code,
      date,
      locked: !!eod.locked,
      float,
      input: draft,
      submittedAt: eod.submittedAt ?? null,
      amended: false,
    };
    const pdf = `/api/report/${encodeURIComponent(data.me.username)}/${date}/pdf`;
    return (
      <>
        <TopBar title={t("dailyReport")} back="/stops" extra={<SyncChip />} />
        <main className="mx-auto flex w-full max-w-3xl flex-col gap-3 p-3 pb-10">
          {!eod.locked && <Notice tone="warn">{t("eodWaitingSync")}</Notice>}
          {eod.locked && online ? (
            <a className="btn btn-primary btn-big" href={pdf} download>
              ⬇ {t("downloadPdf")}
            </a>
          ) : (
            <button type="button" className="btn btn-big" disabled>
              ⬇ {t("downloadPdf")} – {t(eod.locked ? "needInternet" : "eodWaitingSync")}
            </button>
          )}
          <ReportView r={report} />
        </main>
      </>
    );
  }

  // ----- the count -----
  function addExpense() {
    const a = r2(parseFloat(amt));
    if (!desc.trim()) return alert(t("needDesc"));
    if (!(a > 0)) return alert(t("badAmount"));
    if (!photo) return alert(t("needReceipt"));
    setDraft({ ...draft, expenses: [...draft.expenses, { desc: desc.trim(), amount: a, photo: putPhoto(photo) }] });
    log("expense", { desc: desc.trim(), amount: a });
    setDesc("");
    setAmt("");
    setPhoto(null);
  }

  function submit() {
    if (summary.pending.length && !confirm(t("confirmPending", summary.pending.length))) return;
    if (k.diff !== 0 && !draft.reason.trim()) return alert(t("needDiffReason"));
    if (!confirm(t("confirmSubmit"))) return;
    submitEod(date, draft);
    log("eodSubmit", { date, cash: summary.tot.cash, counted: k.counted, diff: k.diff });
    window.scrollTo(0, 0);
  }

  return (
    <>
      <TopBar title={t("endOfDay")} back="/stops" extra={<SyncChip />} />
      <main className="mx-auto flex w-full max-w-xl flex-col gap-3 p-3 pb-10">
        <section className="card flex flex-col gap-2">
          <div className="flex justify-between">
            <b>{data.me.username}</b>
            <span>{date}</span>
          </div>
          <div className="grid grid-cols-4 gap-2 text-center">
            <Mini label={t("m_cash")} value={money(summary.tot.cash)} />
            <Mini label={`PayNow / ${t("m_transfer")}`} value={money(summary.tot.paynow + summary.tot.transfer)} />
            <Mini label={t("m_cheque")} value={money(summary.tot.cheque)} />
            <Mini label={t("owe")} value={money(summary.tot.owe)} />
          </div>
          <div className="hint">{t("stopsDone", summary.rows.length, invoices.length)}</div>
          {summary.pending.length > 0 && (
            <Notice tone="warn">
              {t("pendingStops")}: {summary.pending.map((p) => p.no).join(", ")}
            </Notice>
          )}
        </section>

        <h2 className="px-1 pt-1 font-semibold text-stone-600">{t("countCash")}</h2>
        <section className="card flex flex-col gap-2">
          {DENOMS.map((d) => {
            const n = draft.denoms[d.k] || 0;
            return (
              <div key={d.k} className="grid grid-cols-[4rem_1rem_1fr_6rem] items-center gap-2">
                <b>{d.label}</b>
                <span className="text-stone-400">×</span>
                <input
                  className="input h-11"
                  type="number"
                  inputMode="numeric"
                  min="0"
                  step="1"
                  placeholder="0"
                  value={n || ""}
                  onChange={(e) =>
                    setDraft({ ...draft, denoms: { ...draft.denoms, [d.k]: Math.max(0, parseInt(e.target.value, 10) || 0) } })
                  }
                />
                <b className="text-right">{money(n * d.v)}</b>
              </div>
            );
          })}
        </section>

        <h2 className="px-1 pt-1 font-semibold text-stone-600">{t("expenses")}</h2>
        <section className="card flex flex-col gap-3">
          <p className="hint">{t("expensesHint")}</p>
          {draft.expenses.map((e, ix) => (
            <div key={ix} className="flex items-center gap-2">
              <span className="flex-1">{e.desc}</span>
              <b>{money(e.amount)}</b>
              <Photo refId={e.photo} className="size-9 rounded object-cover" />
              <button
                type="button"
                className="font-bold text-brand"
                onClick={() => setDraft({ ...draft, expenses: draft.expenses.filter((_, i) => i !== ix) })}
              >
                ✕
              </button>
            </div>
          ))}
          <label className="field">
            {t("expDesc")}
            <input className="input" value={desc} onChange={(e) => setDesc(e.target.value)} />
          </label>
          <label className="field">
            {t("amount")}
            <input className="input" type="number" inputMode="decimal" step="0.01" value={amt} onChange={(e) => setAmt(e.target.value)} />
          </label>
          <PhotoInput label={t("receiptPhoto")} value={photo} onChange={setPhoto} />
          <button type="button" className="btn" onClick={addExpense}>
            + {t("addExpense")}
          </button>
        </section>

        <h2 className="px-1 pt-1 font-semibold text-stone-600">{t("reconcile")}</h2>
        <section className="card flex flex-col gap-1">
          <Line label={t("countedTotal")} value={money(k.counted)} />
          <Line label={t("lessFloat")} value={"-" + money(float)} />
          <Line label={t("cashCounted")} value={money(k.net)} strong />
          <hr className="my-1 border-stone-200" />
          <Line label={t("cashCollected")} value={money(summary.tot.cash)} />
          <Line label={t("lessExpenses")} value={"-" + money(k.exp)} />
          <Line label={t("expectedCash")} value={money(k.expected)} strong />
          <div
            className={`mt-2 rounded-xl px-3 py-2 text-center text-lg font-bold ${k.diff === 0 ? "bg-emerald-100 text-emerald-800" : "bg-red-100 text-red-800"}`}
          >
            {k.diff === 0 ? "✓ " + t("tally") : k.diff > 0 ? t("over", money(k.diff)) : t("short", money(-k.diff))}
          </div>
        </section>
        <label className="card field">
          {t("diffReason")}
          <textarea
            className="input h-24 py-2"
            value={draft.reason}
            onChange={(e) => setDraft({ ...draft, reason: e.target.value })}
          />
        </label>
        <button type="button" className="btn btn-primary btn-big" onClick={submit}>
          {t("submitDay")}
        </button>
      </main>
    </>
  );
}

function Mini({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col">
      <b>{value}</b>
      <span className="text-xs text-stone-500">{label}</span>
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
