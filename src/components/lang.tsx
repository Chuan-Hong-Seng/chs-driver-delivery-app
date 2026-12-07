"use client";

import { useCallback, useSyncExternalStore } from "react";
import { translate, type Lang, type TKey } from "@/lib/i18n";

// Language lives in localStorage ("chs.lang"); drivers mostly use Chinese, so that's the default.
// The server always renders Chinese; useSyncExternalStore switches after hydration without a mismatch.
const KEY = "chs.lang";
const listeners = new Set<() => void>();

function subscribe(cb: () => void) {
  listeners.add(cb);
  window.addEventListener("storage", cb);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", cb);
  };
}
const getSnapshot = (): Lang => (localStorage.getItem(KEY) === "en" ? "en" : "zh");
const getServerSnapshot = (): Lang => "zh";

export function useLang() {
  const lang = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const setLang = useCallback((l: Lang) => {
    localStorage.setItem(KEY, l);
    document.documentElement.lang = l === "zh" ? "zh" : "en";
    listeners.forEach((f) => f());
  }, []);
  const t = useCallback((k: TKey | string, ...a: (string | number)[]) => translate(lang, k, ...a), [lang]);
  return { lang, setLang, t };
}

/** Inline translated text for use inside Server Components. */
export function T({ k, args = [] }: { k: TKey; args?: (string | number)[] }) {
  const { t } = useLang();
  return <>{t(k, ...args)}</>;
}
