"use client";

import Link from "next/link";
import { logout } from "@/app/actions";
import { useLang } from "@/components/lang";
import { writeDriverData } from "@/lib/driver-cache";
import { readWork } from "@/lib/outbox";

export function TopBar({
  title,
  titleKey,
  back,
  showLogout = false,
  extra,
}: {
  title?: string;
  titleKey?: string;
  back?: string;
  showLogout?: boolean;
  extra?: React.ReactNode;
}) {
  const { lang, setLang, t } = useLang();
  return (
    <header className="sticky top-0 z-10 flex h-14 items-center gap-2 bg-brand px-3 text-white shadow">
      {back ? (
        <Link href={back} aria-label={t("back")} className="grid size-10 place-items-center rounded-full text-3xl leading-none hover:bg-white/15">
          ‹
        </Link>
      ) : (
        <img src="/icons/icon-192.png" alt="" className="size-8 rounded-lg ring-1 ring-white/40" />
      )}
      <div className="min-w-0 flex-1 truncate text-lg font-semibold">{title ?? t(titleKey ?? "appName")}</div>
      {extra}
      <button
        type="button"
        onClick={() => setLang(lang === "zh" ? "en" : "zh")}
        className="h-9 min-w-10 rounded-full bg-white/15 px-3 text-sm font-semibold hover:bg-white/25"
      >
        {lang === "zh" ? "EN" : "中"}
      </button>
      {showLogout && (
        <form
          action={logout}
          onSubmit={(e) => {
            const n = readWork().outbox.length;
            if (!confirm(n ? t("logoutPending", n) : t("confirmLogout"))) e.preventDefault();
            else writeDriverData(null);
          }}
        >
          <button type="submit" title={t("logout")} aria-label={t("logout")} className="grid size-9 place-items-center rounded-full bg-white/15 text-lg hover:bg-white/25">
            ⏻
          </button>
        </form>
      )}
    </header>
  );
}
