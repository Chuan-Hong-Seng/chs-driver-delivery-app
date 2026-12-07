import { notFound } from "next/navigation";
import { Suspense } from "react";
import { TopBar } from "@/components/top-bar";
import { isDate, safeDecode } from "@/lib/admin-data";
import { requireUser } from "@/lib/auth";
import { creditNotesFor, findInvoice } from "@/lib/invoices";
import { blankStop } from "@/lib/stop";
import { getDriver, stopsFor } from "@/lib/work";
import { StopEditor } from "./stop-editor";

export const metadata = { title: "CHS Driver – Amend delivery" };

type Props = { params: Promise<{ driver: string; date: string; no: string }> };

export default function AmendStopPage({ params }: Props) {
  return (
    <Suspense
      fallback={
        <>
          <TopBar titleKey="amendDelivery" showLogout />
          <main className="mx-auto w-full max-w-3xl p-3">
            <div className="card h-96 animate-pulse" />
          </main>
        </>
      }
    >
      <Content params={params} />
    </Suspense>
  );
}

async function Content({ params }: Props) {
  await requireUser("admin");
  const p = await params;
  if (!isDate(p.date)) notFound();
  const driver = await getDriver(safeDecode(p.driver));
  const inv = await findInvoice(safeDecode(p.no));
  if (!driver || !inv || inv.shipVia !== driver.shipVia) notFound();
  const [stops, creditNotes] = await Promise.all([stopsFor(driver.username, [inv.date]), creditNotesFor([inv])]);
  return (
    <>
      <TopBar titleKey="amendDelivery" back={`/admin/report/${p.driver}/${p.date}`} showLogout />
      <StopEditor
        driver={driver.username}
        date={p.date}
        inv={inv}
        stop={stops[inv.no] ?? blankStop()}
        creditNotes={creditNotes}
      />
    </>
  );
}
