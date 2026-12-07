"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { setReturnCheck } from "@/app/admin/actions";
import { useLang } from "@/components/lang";
import { Photo } from "@/components/work-ui";
import type { WarehouseReturn } from "@/lib/admin-data";
import { fmtQty } from "@/lib/format";

/** Warehouse list of every driver's returns for one day, with a tick per line. */
export function ReturnsView({ date, rows }: { date: string; rows: WarehouseReturn[] }) {
  const { t } = useLang();
  const router = useRouter();
  const [pending, start] = useTransition();
  const done = rows.filter((r) => r.checked).length;

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-3 p-3 pb-10">
      <div className="card flex flex-wrap items-end gap-3">
        <label className="field">
          {t("date")}
          <input
            type="date"
            className="input"
            value={date}
            onChange={(e) => e.target.value && router.push(`/admin/returns/${e.target.value}`)}
          />
        </label>
        <span className="pb-2 font-semibold">
          {t("received")}: {done}/{rows.length}
        </span>
        <button type="button" className="btn" onClick={() => window.print()}>
          🖨 {t("print")}
        </button>
      </div>

      {rows.length === 0 ? (
        <div className="card py-10 text-center text-stone-500">{t("noReturns")}</div>
      ) : (
        <div className="overflow-x-auto rounded-2xl bg-white ring-1 ring-stone-200">
          <table className="w-full min-w-[48rem] text-sm">
            <thead className="bg-stone-50 text-left text-xs text-stone-500">
              <tr>
                <th className="p-2">{t("received")}</th>
                <th className="p-2">{t("driver")}</th>
                <th className="p-2">{t("invoiceNo")}</th>
                <th className="p-2">{t("customer")}</th>
                <th className="p-2">{t("item")}</th>
                <th className="p-2 text-right">{t("qty")}</th>
                <th className="p-2">{t("reason")}</th>
                <th className="p-2" />
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.key} className={`border-t border-stone-100 ${r.checked ? "bg-emerald-50" : ""}`}>
                  <td className="p-2">
                    <input
                      type="checkbox"
                      className="size-5"
                      checked={r.checked}
                      disabled={pending}
                      onChange={(e) => {
                        const on = e.target.checked;
                        start(() => setReturnCheck(date, r.key, on));
                      }}
                    />
                    {r.checkedBy && <div className="text-xs text-stone-500">{r.checkedBy}</div>}
                  </td>
                  <td className="p-2">{r.driver}</td>
                  <td className="p-2">{r.invoice}</td>
                  <td className="p-2">{r.customer}</td>
                  <td className="p-2">
                    <b>{r.d1}</b> {r.d2}
                    <div className="text-xs text-stone-500">{r.code}</div>
                  </td>
                  <td className="p-2 text-right font-semibold">
                    {fmtQty(r.qty)} {r.uom}
                  </td>
                  <td className="p-2">
                    {t("reason_" + r.reason)}
                    {r.note && <div className="text-xs text-stone-500">{r.note}</div>}
                  </td>
                  <td className="p-2">{r.photo && <Photo refId={r.photo} className="size-10 rounded object-cover" />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}
