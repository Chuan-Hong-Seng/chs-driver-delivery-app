import { notFound } from "next/navigation";
import { Suspense } from "react";
import { TopBar } from "@/components/top-bar";
import { eventsFor, isDate, safeDecode } from "@/lib/admin-data";
import { requireUser } from "@/lib/auth";
import { getDriver } from "@/lib/work";
import { ActivityView } from "./activity-ui";

export const metadata = { title: "CHS Driver – Activity" };

type Props = { params: Promise<{ driver: string; date: string }> };

export default function ActivityPage({ params }: Props) {
  return (
    <Suspense
      fallback={
        <>
          <TopBar titleKey="activity" showLogout />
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
  const events = await eventsFor(driver.username, p.date);
  return (
    <>
      <TopBar titleKey="activity" back={`/admin?date=${p.date}`} showLogout />
      <ActivityView driver={driver.username} date={p.date} events={events} />
    </>
  );
}
