"use client";

import { useActionState } from "react";
import { changePassword } from "@/app/actions";
import { useLang } from "@/components/lang";

export function PasswordForm({ username, mustChange }: { username: string; mustChange: boolean }) {
  const { t } = useLang();
  const [state, action, pending] = useActionState(changePassword, null);
  return (
    <form action={action} className="card flex flex-col gap-4">
      <h1 className="text-xl font-bold">{t("changePw")}</h1>
      <p className="text-stone-600">
        <b>{username}</b>
        {mustChange && <> · {t("mustChangePw")}</>}
      </p>
      {/* Hidden username helps phones offer to save the new password. */}
      <input type="text" name="username" autoComplete="username" value={username} readOnly hidden />
      <label className="field">
        {t("newPw")}
        <input name="password" type="password" autoComplete="new-password" minLength={4} className="input" required />
      </label>
      <label className="field">
        {t("confirmPw")}
        <input name="confirm" type="password" autoComplete="new-password" minLength={4} className="input" required />
      </label>
      {state?.error && (
        <p role="alert" className="rounded-xl bg-brand-soft px-3 py-2 text-sm font-medium text-brand">
          {t(state.error)}
        </p>
      )}
      <button type="submit" disabled={pending} className="btn btn-primary btn-big w-full">
        {pending ? t("saving") : t("save")}
      </button>
    </form>
  );
}
