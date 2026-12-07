import { notFound } from "next/navigation";
import { Suspense } from "react";
import { TopBar } from "@/components/top-bar";
import { isDate, safeDecode } from "@/lib/admin-data";
import { requireUser } from "@/lib/auth";
import { eodsFor, getDayReport, getDriver } from "@/lib/work";
import { ClosingEditor } from "./closing-editor";

export const metadata = { title: "CHS Driver – Amend closing" };
export const maxDuration = 300;

type Props = { params: Promise<{ driver: string; date: string }> };

export default function AmendClosingPage({ params }: Props) {
  return (
    <Suspense
      fallback={
        <>
          <TopBar titleKey="amendClosing" showLogout />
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
  if (!driver) notFound();
  const eod = (await eodsFor(driver.username, [p.date]))[p.date];
  if (!eod) notFound();
  const report = await getDayReport(driver, p.date);
  return (
    <>
      <TopBar titleKey="amendClosing" back={`/admin/report/${p.driver}/${p.date}`} showLogout />
      <ClosingEditor driver={driver.username} date={p.date} input={eod.data.input} float={eod.data.float} cash={report.tot.cash} />
    </>
  );
}
