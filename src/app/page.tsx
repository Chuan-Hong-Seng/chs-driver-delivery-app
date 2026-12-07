import { redirect } from "next/navigation";
import { Suspense } from "react";
import { getCurrentUser, homeFor } from "@/lib/auth";

// Entry point (also where the installed app opens): send each person to their own screen.
export default function Home() {
  return (
    <Suspense fallback={<Splash />}>
      <GoHome />
    </Suspense>
  );
}

async function GoHome(): Promise<null> {
  const u = await getCurrentUser();
  if (!u) redirect("/login");
  if (u.mustChange) redirect("/password");
  redirect(homeFor(u));
}

function Splash() {
  return (
    <main className="grid flex-1 place-items-center">
      <img src="/icons/icon-192.png" alt="CHS" className="size-20 animate-pulse rounded-2xl" />
    </main>
  );
}
