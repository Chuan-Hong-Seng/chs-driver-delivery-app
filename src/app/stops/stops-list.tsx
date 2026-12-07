"use client";

import Link from "next/link";
import { useState } from "react";
import { useLang } from "@/components/lang";
import { TopBar } from "@/components/top-bar";
import { SyncChip } from "@/components/work-ui";
import { addr, fmtDT, money } from "@/lib/format";
import { eodOf, stopOf, type Work } from "@/lib/outbox";
import { calc, statusOf, type StopStatus } from "@/lib/stop";
import type { Invoice } from "@/lib/types";
import { useDriverData } from "@/lib/use-driver-data";
import { useWork } from "@/lib/use-work";

export function StopsList() {
  const { t, lang } = useLang();
  const { data, busy, last, refresh } = useDriverData();
  const work = useWork();
  const [day, setDay] = useState<0 | 1>(0);

  const dates = data?.dates;
  const list = dates ? data.invoices.filter((i) => i.date === dates[day]) : [];
  let done = 0;
  let cash = 0;
  let other = 0;
  let owe = 0;
  for (const i of list) {
    const st = stopOf(work, i.no);
    if (st.status !== "done") continue;
    done++;
    const c = calc(i, st);
    cash += c.by.cash;
    other += c.paid - c.by.cash;
    owe += c.owe;
  }
  const todayEod = dates ? eodOf(work, dates[0]) : null;

  return (
    <>
      <TopBar
        title={data ? `${data.me.code ? data.me.code + " · " : ""}${data.me.username}` : t("appName")}
        showLogout
        extra={<SyncChip />}
      />
      <main className="mx-auto flex w-full max-w-xl flex-col gap-3 p-3 pb-10">
        <div className="grid grid-cols-2 gap-1 rounded-2xl bg-stone-200 p-1">
          {([0, 1] as const).map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setDay(d)}
              className={`flex flex-col items-center rounded-xl py-2 font-semibold ${day === d ? "bg-white text-brand shadow-sm" : "text-stone-600"}`}
            >
              {d === 0 ? t("today") : t("tomorrow")}
              <small className="text-xs font-normal text-stone-500">{dates?.[d] ?? ""}</small>
            </button>
          ))}
        </div>

        <div className="flex items-center justify-between gap-2">
          <span className="hint">{data ? t("lastRefresh", fmtDT(data.fetchedAt, lang)) : t("neverRefreshed")}</span>
          <button type="button" className="btn" disabled={busy} onClick={() => void refresh()}>
            ⟳ {busy ? t("refreshing") : t("refresh")}
          </button>
        </div>
        {last === "offline" && <Notice tone="warn">{t("offlineCached")}</Notice>}
        {last === "error" && <Notice tone="warn">{t("needInternet")}</Notice>}
        {work.lastError && <Notice tone="warn">{t(work.lastError.split(":")[0])}</Notice>}

        {data && list.length > 0 && (
          <div className="grid grid-cols-4 gap-2">
            <Stat label={t("delivered")} value={`${done}/${list.length}`} />
            <Stat label={t("m_cash")} value={money(cash)} />
            <Stat label={t("nonCash")} value={money(other)} />
            <Stat label={t("owe")} value={money(owe)} />
          </div>
        )}

        {list.length ? (
          list.map((i) => <StopCard key={i.no} inv={i} work={work} />)
        ) : (
          <div className="card py-10 text-center text-stone-500">
            {busy ? t("refreshing") : data ? t("noInvoices") : t("tapRefresh")}
          </div>
        )}

        {day === 0 && data && (
          <Link href="/eod" className="btn btn-primary btn-big">
            {todayEod?.submitted ? "✓ " + t("eodSubmitted") : "🧮 " + t("endOfDay")}
          </Link>
        )}
      </main>
    </>
  );
}

const TONE: Record<StopStatus, [string, string]> = {
  pending: ["border-l-amber-400", "bg-amber-100 text-amber-800"],
  paid: ["border-l-emerald-500", "bg-emerald-100 text-emerald-800"],
  partial: ["border-l-orange-500", "bg-orange-100 text-orange-800"],
  owe: ["border-l-red-500", "bg-red-100 text-red-800"],
};

function StopCard({ inv, work }: { inv: Invoice; work: Work }) {
  const { t } = useLang();
  const st = stopOf(work, inv.no);
  const s = statusOf(inv, st);
  const amount = s === "pending" ? inv.total : calc(inv, st).due;
  return (
    <Link href={`/stops/${encodeURIComponent(inv.no)}`} className={`card flex flex-col gap-1 border-l-4 active:bg-stone-50 ${TONE[s][0]}`}>
      <div className="flex items-start justify-between gap-2">
        <b className="text-lg leading-snug">{inv.customerName}</b>
        <span className={`badge flex-none ${TONE[s][1]}`}>{t("st_" + s)}</span>
      </div>
      <div className="text-sm text-stone-500">{addr(inv)}</div>
      <div className="flex items-center justify-between text-sm">
        <span>
          {inv.no} · {inv.lines.length} {t("items")}
        </span>
        <b className="text-base">{money(amount)}</b>
      </div>
    </Link>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="card flex flex-col items-center px-1 py-3 text-center">
      <b className="text-base">{value}</b>
      <span className="hint">{label}</span>
    </div>
  );
}

export function Notice({ tone, children }: { tone: "warn" | "info"; children: React.ReactNode }) {
  return (
    <p className={`rounded-xl px-3 py-2 text-sm font-medium ${tone === "warn" ? "bg-amber-100 text-amber-900" : "bg-sky-100 text-sky-900"}`}>
      {children}
    </p>
  );
}
