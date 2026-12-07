"use client";

import { useEffect, useState } from "react";
import { useLang } from "@/components/lang";

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

// "Install the app" card: one-tap button where the browser offers it (Android Chrome, desktop Chrome/Edge),
// step-by-step text where it doesn't (iPhone/iPad Safari, others). Hidden once running as an installed app.
export function InstallCard() {
  const { t } = useLang();
  const [evt, setEvt] = useState<InstallEvent | null>(null);
  const [mode, setMode] = useState<"hidden" | "ios" | "other">("hidden");
  const [done, setDone] = useState(false);

  useEffect(() => {
    const installed =
      matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone;
    const ios =
      /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    // Deferred so the setState doesn't run synchronously inside the effect.
    // The layout's inline script catches an install offer that fires before React has loaded.
    const early = (window as { __installEvt?: InstallEvent }).__installEvt ?? null;
    const id = setTimeout(() => {
      setMode(installed ? "hidden" : ios ? "ios" : "other");
      if (early) setEvt(early);
    }, 0);
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setEvt(e as InstallEvent);
    };
    const onInstalled = () => setDone(true);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      clearTimeout(id);
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (mode === "hidden") return null;
  return (
    <div className="card flex gap-3">
      <img src="/icons/icon-192.png" alt="" className="size-12 flex-none rounded-xl" />
      <div className="min-w-0 flex-1">
        <b>{t("installTitle")}</b>
        <p className="hint mt-1 mb-2">{done ? t("installDone") : t("installWhy")}</p>
        {done ? null : evt ? (
          <button
            type="button"
            className="btn btn-primary w-full"
            onClick={async () => {
              await evt.prompt();
              const r = await evt.userChoice.catch(() => null);
              setEvt(null);
              if (r?.outcome === "accepted") setDone(true);
            }}
          >
            ⬇ {t("installBtn")}
          </button>
        ) : (
          <p className="hint">{mode === "ios" ? t("installIos") : t("installOther")}</p>
        )}
      </div>
    </div>
  );
}
