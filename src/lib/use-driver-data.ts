"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { readDriverData, refreshDriverData, subscribeDriverData, type RefreshResult } from "@/lib/driver-cache";
import { sgDay } from "@/lib/dates";

/**
 * The driver's invoices from the phone's saved copy, plus a refresh() that downloads a new one.
 * Downloads automatically when nothing is saved yet or the saved copy is from an earlier day.
 */
export function useDriverData() {
  const router = useRouter();
  const data = useSyncExternalStore(subscribeDriverData, readDriverData, () => null);
  const [busy, setBusy] = useState(false);
  const [last, setLast] = useState<RefreshResult | null>(null);
  const auto = useRef(false);

  const refresh = useCallback(async () => {
    setBusy(true);
    const r = await refreshDriverData();
    setBusy(false);
    setLast(r);
    if (r === "expired") router.replace("/login");
    if (r === "mustChange") router.replace("/password");
    return r;
  }, [router]);

  useEffect(() => {
    if (auto.current) return;
    auto.current = true;
    const saved = readDriverData();
    if (!saved || saved.dates[0] !== sgDay(0)) {
      // Deferred so state updates don't run synchronously inside the effect.
      setTimeout(() => void refresh(), 0);
    }
  }, [refresh]);

  return { data, busy, last, refresh };
}
