// The driver's last downloaded invoices, kept on the phone so the list opens without signal.
// Browser-only module (uses localStorage).
import { mergeServer } from "@/lib/outbox";
import type { DriverData } from "@/lib/types";

const KEY = "chs.driver";
const listeners = new Set<() => void>();
let memo: { raw: string | null; data: DriverData | null } = { raw: null, data: null };

export function readDriverData(): DriverData | null {
  const raw = localStorage.getItem(KEY);
  if (raw !== memo.raw) {
    let data: DriverData | null = null;
    try {
      data = raw ? (JSON.parse(raw) as DriverData) : null;
    } catch {}
    memo = { raw, data };
  }
  return memo.data;
}

export function writeDriverData(d: DriverData | null) {
  if (d) localStorage.setItem(KEY, JSON.stringify(d));
  else localStorage.removeItem(KEY);
  listeners.forEach((f) => f());
}

export function subscribeDriverData(cb: () => void) {
  listeners.add(cb);
  window.addEventListener("storage", cb);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", cb);
  };
}

export type RefreshResult = "ok" | "offline" | "expired" | "mustChange" | "error";

/** Download today's and tomorrow's invoices and keep them on the phone. */
export async function refreshDriverData(): Promise<RefreshResult> {
  let r: Response;
  try {
    r = await fetch("/api/driver/invoices", { cache: "no-store" });
  } catch {
    return "offline";
  }
  if (r.status === 401) {
    writeDriverData(null);
    return "expired";
  }
  if (r.status === 403) return "mustChange";
  if (!r.ok) return "error";
  const d = (await r.json()) as DriverData;
  writeDriverData(d);
  mergeServer(d);
  return "ok";
}
