import { Suspense } from "react";
import { TopBar } from "@/components/top-bar";
import { homeFor, requireUser } from "@/lib/auth";
import { PasswordForm } from "./password-form";

export const metadata = { title: "CHS Driver – Password" };

export default function PasswordPage() {
  return (
    <Suspense fallback={<main className="mx-auto w-full max-w-md p-4"><div className="card h-72 animate-pulse" /></main>}>
      <Content />
    </Suspense>
  );
}

async function Content() {
  const u = await requireUser(undefined, { allowMustChange: true });
  return (
    <>
      <TopBar back={u.mustChange ? undefined : homeFor(u)} showLogout />
      <main className="mx-auto w-full max-w-md p-4">
        <PasswordForm username={u.username} mustChange={u.mustChange} />
      </main>
    </>
  );
}
