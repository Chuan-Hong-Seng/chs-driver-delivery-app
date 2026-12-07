"use client";

import Link from "next/link";
import { useState } from "react";
import { useLang } from "@/components/lang";
import { TopBar } from "@/components/top-bar";
import { addr, fmtDT, money } from "@/lib/format";
import { useDriverData } from "@/lib/use-driver-data";
import type { Invoice } from "@/lib/types";

export function StopsList() {
  const { t, lang } = useLang();
  const { data, busy, last, refresh } = useDriverData();
  const [day, setDay] = useState<0 | 1>(0);

  const dates = data?.dates;
  const list = dates ? data.invoices.filter((i) => i.date === dates[day]) : [];
  const total = list.reduce((a, i) => a + i.total, 0);

  return (
    <>
      <TopBar title={data ? `${data.me.code ? data.me.code + " · " : ""}${data.me.username}` : t("appName")} showLogout />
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
          <span className="hint">
            {data ? t("lastRefresh", fmtDT(data.fetchedAt, lang)) : t("neverRefreshed")}
          </span>
          <button type="button" className="btn" disabled={busy} onClick={() => void refresh()}>
            ⟳ {busy ? t("refreshing") : t("refresh")}
          </button>
        </div>
        {last === "offline" && <Notice tone="warn">{t("offlineCached")}</Notice>}
        {last === "error" && <Notice tone="warn">{t("needInternet")}</Notice>}

        {data && list.length > 0 && (
          <div className="grid grid-cols-2 gap-2">
            <Stat label={t("delivered")} value={`0/${list.length}`} />
            <Stat label={t("invTotal")} value={money(total)} />
          </div>
        )}

        {list.length ? (
          list.map((i) => <StopCard key={i.no} inv={i} />)
        ) : (
          <div className="card py-10 text-center text-stone-500">
            {busy ? t("refreshing") : data ? t("noInvoices") : t("tapRefresh")}
          </div>
        )}

        <p className="hint px-1">{t("demoNote")}</p>
        <p className="hint px-1">{t("stageNote")}</p>
      </main>
    </>
  );
}

function StopCard({ inv }: { inv: Invoice }) {
  const { t } = useLang();
  return (
    <Link href={`/stops/${encodeURIComponent(inv.no)}`} className="card flex flex-col gap-1 border-l-4 border-l-amber-400 active:bg-stone-50">
      <div className="flex items-start justify-between gap-2">
        <b className="text-lg leading-snug">{inv.customerName}</b>
        <span className="badge flex-none bg-amber-100 text-amber-800">{t("st_pending")}</span>
      </div>
      <div className="text-sm text-stone-500">{addr(inv)}</div>
      <div className="flex items-center justify-between text-sm">
        <span>
          {inv.no} · {inv.lines.length} {t("items")}
        </span>
        <b className="text-base">{money(inv.total)}</b>
      </div>
    </Link>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="card flex flex-col items-center p-3">
      <b className="text-lg">{value}</b>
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
