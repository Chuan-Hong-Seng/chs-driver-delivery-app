import { notFound } from "next/navigation";
import { Suspense } from "react";
import { TopBar } from "@/components/top-bar";
import { amendmentsFor, isDate, safeDecode } from "@/lib/admin-data";
import { requireUser } from "@/lib/auth";
import { getDayReport, getDriver } from "@/lib/work";
import { AdminReport } from "./report-ui";

export const metadata = { title: "CHS Driver – Daily report" };
export const maxDuration = 300;

type Props = { params: Promise<{ driver: string; date: string }> };

export default function ReportPage({ params }: Props) {
  return (
    <>
      <TopBar titleKey="dailyReport" back="/admin" showLogout />
      <Suspense fallback={<main className="mx-auto w-full max-w-5xl p-3"><div className="card h-96 animate-pulse" /></main>}>
        <Content params={params} />
      </Suspense>
    </>
  );
}

async function Content({ params }: Props) {
  await requireUser("admin");
  const p = await params;
  const name = safeDecode(p.driver);
  if (!isDate(p.date)) notFound();
  const driver = await getDriver(name);
  if (!driver) notFound();
  const [report, amendments] = await Promise.all([getDayReport(driver, p.date), amendmentsFor(driver.username, p.date)]);
  return <AdminReport report={report} amendments={amendments} />;
}
