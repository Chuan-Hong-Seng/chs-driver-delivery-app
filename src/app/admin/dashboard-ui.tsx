"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState } from "react";
import { useLang } from "@/components/lang";
import type { DriverCard, LastEvent } from "@/lib/admin-data";
import { fmtDT, money, telNo } from "@/lib/format";
import { saveFloat, type AdminState } from "./actions";

const enc = encodeURIComponent;

export function DashboardView({ date, cards, float }: { date: string; cards: DriverCard[]; float: number }) {
  const { t } = useLang();
  const router = useRouter();
  const active = cards.filter((c) => c.invoices > 0 || c.closed);
  const idle = cards.filter((c) => !(c.invoices > 0 || c.closed));
  const sum = active.reduce(
    (a, c) => ({ cash: a.cash + c.tot.cash, other: a.other + c.tot.paynow + c.tot.transfer + c.tot.cheque, owe: a.owe + c.tot.owe }),
    { cash: 0, other: 0, owe: 0 },
  );

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-3 p-3 pb-10">
      <div className="card flex flex-wrap items-end gap-3">
        <label className="field">
          {t("date")}
          <input
            type="date"
            className="input"
            value={date}
            onChange={(e) => e.target.value && router.push(`/admin?date=${e.target.value}`)}
          />
        </label>
        <Link className="btn" href={`/admin/returns/${date}`}>
          ↩ {t("returnsList")}
        </Link>
        <Link className="btn" href="/admin/users">
          🔑 {t("users")}
        </Link>
        <button type="button" className="btn" onClick={() => router.refresh()}>
          ⟳ {t("refresh")}
        </button>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label={t("eodDone")} value={`${active.filter((c) => c.closed).length}/${active.length}`} />
        <Stat label={t("m_cash")} value={money(sum.cash)} />
        <Stat label={t("nonCash")} value={money(sum.other)} />
        <Stat label={t("owe")} value={money(sum.owe)} />
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {active.map((c) => (
          <DriverCardView key={c.username} c={c} date={date} />
        ))}
      </div>
      {active.length === 0 && <div className="card py-10 text-center text-stone-500">{t("noInvoices")}</div>}
      {idle.length > 0 && (
        <p className="hint px-1">
          {t("noInvoicesFor")}: {idle.map((c) => c.username).join(", ")}
        </p>
      )}

      <FloatForm float={float} />
    </main>
  );
}

function DriverCardView({ c, date }: { c: DriverCard; date: string }) {
  const { t, lang } = useLang();
  const report = `/admin/report/${enc(c.username)}/${date}`;
  return (
    <div className="card flex flex-col gap-2">
      <div className="flex items-start justify-between gap-2">
        <div>
          <b className="text-lg">{c.username}</b>
          <div className="hint">
            {c.code ? `${c.code} · ` : ""}
            {c.shipVia}
            {c.phone && (
              <>
                {" · "}
                <a className="text-brand" href={`tel:${telNo(c.phone)}`}>
                  {c.phone}
                </a>
              </>
            )}
          </div>
        </div>
        <div className="flex flex-col items-end gap-1">
          <span className={`badge ${c.closed ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}`}>
            {c.closed ? t("eodDone") : t("eodNotYet")}
          </span>
          {c.amended && <span className="badge bg-violet-100 text-violet-800">✎ {t("amendedByAdmin")}</span>}
        </div>
      </div>
      <div className="grid grid-cols-4 gap-1 text-center">
        <Mini label={t("delivered")} value={`${c.delivered}/${c.invoices}`} />
        <Mini label={t("m_cash")} value={money(c.tot.cash)} />
        <Mini label={t("nonCash")} value={money(c.tot.paynow + c.tot.transfer + c.tot.cheque)} />
        <Mini label={t("owe")} value={money(c.tot.owe)} tone={c.tot.owe ? "text-red-700" : ""} />
      </div>
      <div className="flex flex-wrap gap-x-3 text-sm">
        <span>
          ↩ {t("returnsShort")}: <b>{c.returns}</b>
        </span>
        {c.diff !== null && (
          <span className={c.diff ? "font-semibold text-red-700" : "text-emerald-700"}>
            {c.diff === 0 ? "✓ " + t("tally") : c.diff > 0 ? t("over", money(c.diff)) : t("short", money(-c.diff))}
          </span>
        )}
      </div>
      <LastLine last={c.last} lang={lang} />
      <div className="flex flex-wrap gap-2">
        <Link className="btn h-9 px-3 text-sm" href={report}>
          🧾 {t("dailyReport")}
        </Link>
        <a className="btn h-9 px-3 text-sm" href={`/api/report/${enc(c.username)}/${date}/pdf`} download>
          ⬇ PDF
        </a>
        <Link className="btn h-9 px-3 text-sm" href={`/admin/activity/${enc(c.username)}/${date}`}>
          📋 {t("activity")}
        </Link>
      </div>
    </div>
  );
}

function LastLine({ last, lang }: { last: LastEvent | null; lang: "zh" | "en" }) {
  const { t } = useLang();
  if (!last) return <div className="hint">{t("noActivity")}</div>;
  const pos = last.data?.pos;
  return (
    <div className="hint">
      {t("lastActivity")}: {fmtDT(last.ts, lang)} · {t("ev_" + last.type)}
      {pos && (
        <>
          {" · "}
          <a className="text-brand" href={`https://www.google.com/maps?q=${pos.lat},${pos.lng}`} target="_blank" rel="noopener noreferrer">
            📍 GPS
          </a>
        </>
      )}
    </div>
  );
}

function FloatForm({ float }: { float: number }) {
  const { t } = useLang();
  const [state, action, pending] = useActionState<AdminState, FormData>(saveFloat, null);
  return (
    <form action={action} className="card flex flex-wrap items-end gap-3">
      <label className="field">
        {t("floatAmount")}
        <input className="input w-40" name="float" type="number" step="0.01" min="0" defaultValue={float} />
      </label>
      <button className="btn btn-primary" disabled={pending}>
        {pending ? t("saving") : t("save")}
      </button>
      {state?.ok && <span className="text-sm font-semibold text-emerald-700">✓ {t("saved")}</span>}
    </form>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="card flex flex-col items-center p-3 text-center">
      <b className="text-lg">{value}</b>
      <span className="hint">{label}</span>
    </div>
  );
}

function Mini({ label, value, tone = "" }: { label: string; value: string; tone?: string }) {
  return (
    <div className="flex flex-col">
      <b className={tone}>{value}</b>
      <span className="text-xs text-stone-500">{label}</span>
    </div>
  );
}
