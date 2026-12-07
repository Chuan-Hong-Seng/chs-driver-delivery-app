import { notFound } from "next/navigation";
import { Suspense } from "react";
import { TopBar } from "@/components/top-bar";
import { isDate, returnsForDay } from "@/lib/admin-data";
import { requireUser } from "@/lib/auth";
import { ReturnsView } from "./returns-ui";

export const metadata = { title: "CHS Driver – Returns list" };
export const maxDuration = 300;

type Props = { params: Promise<{ date: string }> };

export default function ReturnsPage({ params }: Props) {
  return (
    <Suspense
      fallback={
        <>
          <TopBar titleKey="returnsList" showLogout />
          <main className="mx-auto w-full max-w-5xl p-3">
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
  const { date } = await params;
  if (!isDate(date)) notFound();
  const rows = await returnsForDay(date);
  return (
    <>
      <TopBar titleKey="returnsList" back={`/admin?date=${date}`} showLogout />
      <ReturnsView date={date} rows={rows} />
    </>
  );
}
