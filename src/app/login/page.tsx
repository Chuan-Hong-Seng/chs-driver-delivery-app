import { Suspense } from "react";
import { InstallCard } from "@/components/install-card";
import { TopBar } from "@/components/top-bar";
import { getPool } from "@/lib/db";
import { LoginForm, type LoginUser } from "./login-form";

export const metadata = { title: "CHS Driver – Login" };

export default function LoginPage() {
  return (
    <>
      <TopBar />
      <main className="mx-auto flex w-full max-w-md flex-col gap-4 p-4">
        <Suspense fallback={<div className="card h-96 animate-pulse" />}>
          <Login />
        </Suspense>
        <InstallCard />
      </main>
    </>
  );
}

// Active logins for the name picker (drivers first by code, admin last).
async function Login() {
  const { rows } = await getPool().query(
    "select username, role, code from app_users where active order by role desc, code nulls last, username",
  );
  return <LoginForm users={rows as LoginUser[]} />;
}
