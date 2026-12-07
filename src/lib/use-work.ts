"use client";

import { useEffect, useSyncExternalStore } from "react";
import { readServerWork, readWork, startSync, subscribeWork } from "@/lib/outbox";

/** The driver's saved work on this phone; starts sending the outbox in the background. */
export function useWork() {
  const work = useSyncExternalStore(subscribeWork, readWork, readServerWork);
  useEffect(() => startSync(), []);
  return work;
}

function subscribeOnline(cb: () => void) {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
}
export function useOnline() {
  return useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);
}
