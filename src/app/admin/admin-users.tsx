"use client";

import Link from "next/link";
import { useActionState } from "react";
import { resetPassword } from "@/app/actions";
import { useLang } from "@/components/lang";
import { fmtDT } from "@/lib/format";

export type AdminUserRow = {
  username: string;
  role: "driver" | "admin";
  code: string | null;
  phone: string | null;
  mustChange: boolean;
  lastLogin: string | null;
};

export function AdminUsers({ users, me }: { users: AdminUserRow[]; me: string }) {
  const { t, lang } = useLang();
  const [state, action, pending] = useActionState(resetPassword, null);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2 px-1">
        <h1 className="text-xl font-bold">
          {t("users")} ({users.length})
        </h1>
        <Link href="/password" className="btn">
          {t("changePw")}
        </Link>
      </div>

      {state?.tempPassword && (
        <div role="status" className="card border-l-4 border-l-emerald-500">
          {t("newTempPw", state.ok ?? "")}
          <div className="mt-2 font-mono text-3xl font-bold tracking-widest">{state.tempPassword}</div>
        </div>
      )}
      {state?.error && <p className="rounded-xl bg-brand-soft px-3 py-2 text-sm font-medium text-brand">{t(state.error)}</p>}

      <div className="card divide-y divide-stone-100 p-0">
        {users.map((u) => (
          <div key={u.username} className="flex items-center gap-3 px-4 py-3">
            <div className="min-w-0 flex-1">
              <div className="font-semibold">
                {u.code && <span className="text-stone-400">{u.code} · </span>}
                {u.username} {u.username === me && <span className="hint">{t("youAdmin")}</span>}
              </div>
              <div className="hint">
                {u.role === "admin" ? t("admin") : t("driver")}
                {u.phone ? ` · ${u.phone}` : ""} ·{" "}
                <span className={u.mustChange ? "text-amber-700" : "text-emerald-700"}>
                  {u.mustChange ? t("pwTemp") : t("pwSet")}
                </span>
                {u.lastLogin ? ` · ${t("login")} ${fmtDT(u.lastLogin, lang)}` : ""}
              </div>
            </div>
            {u.username !== me && (
              <form
                action={action}
                onSubmit={(e) => {
                  if (!confirm(t("confirmReset", u.username))) e.preventDefault();
                }}
              >
                <input type="hidden" name="username" value={u.username} />
                <button type="submit" disabled={pending} className="btn h-9 px-3 text-sm">
                  {t("resetPw")}
                </button>
              </form>
            )}
          </div>
        ))}
      </div>

      <p className="hint px-1">{t("autoDrivers")}</p>
      <p className="hint px-1">{t("adminStageNote")}</p>
    </div>
  );
}
