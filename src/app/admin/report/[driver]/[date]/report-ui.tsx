"use client";

import Link from "next/link";
import { useLang } from "@/components/lang";
import { ReportView } from "@/components/report-view";
import type { Amendment } from "@/lib/admin-data";
import { fmtDT } from "@/lib/format";
import type { DayReport } from "@/lib/stop";

const enc = encodeURIComponent;

export function AdminReport({ report, amendments }: { report: DayReport; amendments: Amendment[] }) {
  const { t, lang } = useLang();
  const base = `/admin/report/${enc(report.driver)}/${report.date}`;
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-3 p-3 pb-10">
      <div className="flex flex-wrap gap-2">
        <a className="btn btn-primary" href={`/api/report/${enc(report.driver)}/${report.date}/pdf`} download>
          ⬇ {t("downloadPdf")}
        </a>
        {report.locked && (
          <Link className="btn" href={`${base}/closing`}>
            ✎ {t("amendClosing")}
          </Link>
        )}
        <Link className="btn" href={`/admin/activity/${enc(report.driver)}/${report.date}`}>
          📋 {t("activity")}
        </Link>
      </div>

      <ReportView r={report} editHref={(no) => `${base}/stop/${enc(no)}`} />

      {report.pending.length > 0 && (
        <section className="card flex flex-wrap gap-2 text-sm">
          <span className="font-semibold">{t("amendPending")}:</span>
          {report.pending.map((p) => (
            <Link key={p.no} className="font-semibold text-brand" href={`${base}/stop/${enc(p.no)}`}>
              ✎ {p.no}
            </Link>
          ))}
        </section>
      )}

      <section className="card">
        <h3 className="mb-2 font-semibold">{t("amendHistory")}</h3>
        {amendments.length === 0 ? (
          <p className="hint">{t("noAmendments")}</p>
        ) : (
          <div className="flex flex-col divide-y divide-stone-100 text-sm">
            {amendments.map((a) => (
              <div key={a.id} className="py-2">
                <div className="flex flex-wrap justify-between gap-2">
                  <b>
                    {a.target === "eod" ? t("amendClosing") : `${t("invoiceNo")} ${a.ref}`}
                  </b>
                  <span className="text-stone-500">
                    {fmtDT(a.at, lang)} · {a.by}
                  </span>
                </div>
                <div>
                  {t("note")}: {a.note}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
