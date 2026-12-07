"use client";

import { useActionState } from "react";
import { login } from "@/app/actions";
import { useLang } from "@/components/lang";
import { readDriverData, writeDriverData } from "@/lib/driver-cache";

export type LoginUser = { username: string; role: "driver" | "admin"; code: string | null };

export function LoginForm({ users }: { users: LoginUser[] }) {
  const { t } = useLang();
  const [state, action, pending] = useActionState(login, null);
  const drivers = users.filter((u) => u.role === "driver");
  const admins = users.filter((u) => u.role === "admin");

  return (
    <form
      action={action}
      onSubmit={(e) => {
        // A different person on this phone: drop the previous driver's saved invoices.
        const who = new FormData(e.currentTarget).get("username");
        if (readDriverData()?.me.username !== who) writeDriverData(null);
      }}
      className="card flex flex-col gap-4"
    >
      <div className="flex flex-col items-center gap-2 pt-2">
        <img src="/icons/icon-192.png" alt="" className="size-20 rounded-2xl" />
        <h1 className="text-xl font-bold">{t("appName")}</h1>
      </div>
      <label className="field">
        {t("user")}
        <select name="username" className="input" required defaultValue="">
          <option value="" disabled>
            —
          </option>
          <optgroup label={t("driver")}>
            {drivers.map((d) => (
              <option key={d.username} value={d.username}>
                {d.code ? `${d.code} · ` : ""}
                {d.username}
              </option>
            ))}
          </optgroup>
          <optgroup label={t("admin")}>
            {admins.map((a) => (
              <option key={a.username} value={a.username}>
                {a.username}
              </option>
            ))}
          </optgroup>
        </select>
      </label>
      <label className="field">
        {t("password")}
        <input name="password" type="password" autoComplete="current-password" className="input" required />
      </label>
      {state?.error && (
        <p role="alert" className="rounded-xl bg-brand-soft px-3 py-2 text-sm font-medium text-brand">
          {t(state.error)}
        </p>
      )}
      <button type="submit" disabled={pending} className="btn btn-primary btn-big w-full">
        {pending ? t("loggingIn") : t("login")}
      </button>
      <p className="hint text-center">{t("loginHint")}</p>
    </form>
  );
}
