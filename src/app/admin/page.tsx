import { Suspense } from "react";
import { TopBar } from "@/components/top-bar";
import { dashboard, isDate } from "@/lib/admin-data";
import { requireUser } from "@/lib/auth";
import { sgDay } from "@/lib/dates";
import { DashboardView } from "./dashboard-ui";

export const metadata = { title: "CHS Driver – Admin" };
export const maxDuration = 300;

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default function AdminPage({ searchParams }: Props) {
  return (
    <>
      <TopBar titleKey="adminTitle" showLogout />
      <Suspense fallback={<Loading />}>
        <Content searchParams={searchParams} />
      </Suspense>
    </>
  );
}

function Loading() {
  return (
    <main className="mx-auto grid w-full max-w-5xl gap-3 p-3 sm:grid-cols-2">
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="card h-48 animate-pulse" />
      ))}
    </main>
  );
}

async function Content({ searchParams }: Props) {
  await requireUser("admin");
  const sp = await searchParams;
  const q = typeof sp.date === "string" ? sp.date : undefined;
  const date = isDate(q) ? q : sgDay(0);
  const { cards, float } = await dashboard(date);
  return <DashboardView date={date} cards={cards} float={float} />;
}
