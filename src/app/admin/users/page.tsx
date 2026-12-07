import { Suspense } from "react";
import { TopBar } from "@/components/top-bar";
import { requireUser } from "@/lib/auth";
import { getPool } from "@/lib/db";
import { AdminUsers, type AdminUserRow } from "../admin-users";

export const metadata = { title: "CHS Driver – Users" };

export default function AdminPage() {
  return (
    <Suspense fallback={<main className="mx-auto w-full max-w-3xl p-3"><div className="card h-96 animate-pulse" /></main>}>
      <Content />
    </Suspense>
  );
}

async function Content() {
  const me = await requireUser("admin");
  const { rows } = await getPool().query(
    `select u.username, u.role, u.code, u.phone, u.must_change,
            (select max(s.created_at) from sessions s where s.username = u.username) as last_login
       from app_users u where u.active
      order by u.role desc, u.code nulls last, u.username`,
  );
  const users: AdminUserRow[] = rows.map((r) => ({
    username: r.username,
    role: r.role,
    code: r.code,
    phone: r.phone,
    mustChange: r.must_change,
    lastLogin: r.last_login ? new Date(r.last_login).toISOString() : null,
  }));
  return (
    <>
      <TopBar titleKey="users" back="/admin" showLogout />
      <main className="mx-auto w-full max-w-3xl p-3 pb-10">
        <AdminUsers users={users} me={me.username} />
      </main>
    </>
  );
}
