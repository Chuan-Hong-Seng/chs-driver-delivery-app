"use client";

import { useRouter } from "next/navigation";
import { useLang } from "@/components/lang";
import type { LastEvent } from "@/lib/admin-data";
import { fmtDT, money } from "@/lib/format";

/** A driver's activity log for one day, newest first, with GPS links. */
export function ActivityView({ driver, date, events }: { driver: string; date: string; events: LastEvent[] }) {
  const { t, lang } = useLang();
  const router = useRouter();
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-3 p-3 pb-10">
      <div className="card flex flex-wrap items-end gap-3">
        <b className="pb-2 text-lg">{driver}</b>
        <label className="field">
          {t("date")}
          <input
            type="date"
            className="input"
            value={date}
            onChange={(e) => e.target.value && router.push(`/admin/activity/${encodeURIComponent(driver)}/${e.target.value}`)}
          />
        </label>
      </div>
      {events.length === 0 ? (
        <div className="card py-10 text-center text-stone-500">{t("noActivity")}</div>
      ) : (
        <div className="card divide-y divide-stone-100 p-0">
          {events.map((e, i) => {
            const pos = e.data?.pos;
            const inv = typeof e.data?.inv === "string" ? e.data.inv : null;
            const amount = typeof e.data?.amount === "number" ? e.data.amount : null;
            return (
              <div key={i} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-sm">
                <span className="w-32 text-stone-500">{fmtDT(e.ts, lang)}</span>
                <b className="flex-1">
                  {t("ev_" + e.type)}
                  {inv && <span className="font-normal text-stone-600"> · {inv}</span>}
                  {amount !== null && <span className="font-normal text-stone-600"> · {money(amount)}</span>}
                </b>
                {pos ? (
                  <a
                    className="text-brand"
                    href={`https://www.google.com/maps?q=${pos.lat},${pos.lng}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    📍 GPS
                  </a>
                ) : (
                  <span className="text-stone-400">{t("gpsNone")}</span>
                )}
              </div>
            );
          })}
        </div>
      )}
    </main>
  );
}
