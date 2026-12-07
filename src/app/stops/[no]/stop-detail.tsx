"use client";

import { useParams } from "next/navigation";
import { useLang } from "@/components/lang";
import { TopBar } from "@/components/top-bar";
import { addrLines, fmtQty, mapUrl, money, telNo } from "@/lib/format";
import { useDriverData } from "@/lib/use-driver-data";
import { Notice } from "../stops-list";

export function StopDetail() {
  const { t } = useLang();
  const { no } = useParams<{ no: string }>();
  const invNo = decodeURIComponent(no);
  const { data, busy } = useDriverData();
  const inv = data?.invoices.find((i) => i.no === invNo);

  if (!inv) {
    return (
      <>
        <TopBar title={invNo} back="/stops" />
        <main className="mx-auto w-full max-w-xl p-3">
          <div className="card py-10 text-center text-stone-500">{busy || !data ? t("refreshing") : t("notFound")}</div>
        </main>
      </>
    );
  }

  const cns = (data?.creditNotes ?? []).filter((c) => c.customerCode === inv.customerCode);
  const phone = inv.phone?.trim();

  return (
    <>
      <TopBar title={inv.no} back="/stops" />
      <main className="mx-auto flex w-full max-w-xl flex-col gap-3 p-3 pb-10">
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
              <a className="btn" href={`tel:${telNo(phone)}`}>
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
          {inv.lines.map((l, ix) => (
            <div key={l.id} className="flex items-start justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <div className="font-medium leading-snug">
                  <span className="text-stone-400">{ix + 1}.</span> {l.d1}
                </div>
                {l.d2 && <div className="mt-0.5 whitespace-pre-line text-sm text-stone-500">{l.d2}</div>}
                <div className="mt-1 text-sm">
                  <b className="text-base">{fmtQty(l.qty)}</b> {l.uom} <span className="text-stone-400">@ {money(l.price)}</span>
                </div>
              </div>
              <b className="flex-none">{money(l.sub)}</b>
            </div>
          ))}
        </section>

        {cns.length > 0 && (
          <>
            <h2 className="px-1 pt-1 font-semibold text-stone-600">{t("creditNotes")}</h2>
            <section className="card divide-y divide-stone-100 p-0">
              {cns.map((cn) => (
                <div key={cn.no} className="flex items-start justify-between gap-3 px-4 py-3">
                  <div className="min-w-0">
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
                  <b className="flex-none">-{money(cn.unapplied)}</b>
                </div>
              ))}
            </section>
          </>
        )}

        <Notice tone="info">{t("stageNote")}</Notice>
      </main>
    </>
  );
}
