// The driver's work on the phone: deliveries, closing, photos and activity are saved in
// localStorage first and sent to /api/driver/sync when there is signal (ported from prototype store.js).
// Browser-only module.
import { blankEod, blankStop, type DayReport, type EodInput, type StopData } from "@/lib/stop";
import type { DriverData } from "@/lib/types";

type Op =
  | { qid: string; kind: "stop"; invoiceNo: string; data: StopData }
  | { qid: string; kind: "event"; id: string; ts: string; type: string; data: Record<string, unknown> }
  | { qid: string; kind: "photo"; id: string }
  | { qid: string; kind: "eod"; date: string; data: EodInput };

type WithoutQid<T> = T extends unknown ? Omit<T, "qid"> : never;
type NewOp = WithoutQid<Op>;

export type LocalEod = {
  draft: EodInput;
  submitted?: boolean; // closed on this phone (may still be waiting to sync)
  locked?: boolean; // the server has it
  submittedAt?: string;
  float?: number;
  report?: DayReport;
};
export type Work = {
  user: string | null;
  stops: Record<string, StopData>;
  eods: Record<string, LocalEod>;
  outbox: Op[];
  lastError: string | null;
};

const KEY = "chs.work";
const PHOTO = "chs.photo.";
const empty = (): Work => ({ user: null, stops: {}, eods: {}, outbox: [], lastError: null });
const listeners = new Set<() => void>();
let memo: { raw: string | null; work: Work } = { raw: null, work: empty() };
const SERVER_WORK = empty();

export function readWork(): Work {
  const raw = localStorage.getItem(KEY);
  if (raw !== memo.raw) {
    let work = empty();
    try {
      work = raw ? { ...empty(), ...(JSON.parse(raw) as Work) } : empty();
    } catch {}
    memo = { raw, work };
  }
  return memo.work;
}
export const readServerWork = () => SERVER_WORK;

function write(w: Work) {
  try {
    localStorage.setItem(KEY, JSON.stringify(w));
  } catch {
    prunePhotos(w);
    localStorage.setItem(KEY, JSON.stringify(w));
  }
  listeners.forEach((f) => f());
}
function update(fn: (w: Work) => void) {
  const w: Work = structuredClone(readWork());
  fn(w);
  write(w);
}

export function subscribeWork(cb: () => void) {
  listeners.add(cb);
  window.addEventListener("storage", cb);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", cb);
  };
}

const uid = () => crypto.randomUUID();

function enqueue(w: Work, op: NewOp) {
  const same = (o: Op) =>
    o.kind === op.kind &&
    ((op.kind === "stop" && o.kind === "stop" && o.invoiceNo === op.invoiceNo) ||
      (op.kind === "eod" && o.kind === "eod" && o.date === op.date) ||
      (op.kind === "event" && o.kind === "event" && o.id === op.id));
  w.outbox = w.outbox.filter((o) => !same(o));
  w.outbox.push({ ...op, qid: uid() } as Op);
  scheduleSync();
}

// ----- deliveries -----
export const stopOf = (w: Work, no: string): StopData => w.stops[no] ?? blankStop();

export function saveStop(no: string, st: StopData) {
  update((w) => {
    const data = { ...st, updatedAt: new Date().toISOString() };
    w.stops[no] = data;
    enqueue(w, { kind: "stop", invoiceNo: no, data });
  });
}

// ----- closing -----
export const eodOf = (w: Work, date: string): LocalEod => w.eods[date] ?? { draft: blankEod() };

export function saveEodDraft(date: string, draft: EodInput) {
  update((w) => {
    w.eods[date] = { ...eodOf(w, date), draft };
  });
}

export function submitEod(date: string, draft: EodInput) {
  update((w) => {
    w.eods[date] = { ...eodOf(w, date), draft, submitted: true, submittedAt: new Date().toISOString() };
    enqueue(w, { kind: "eod", date, data: draft });
  });
}

// ----- photos -----
export function putPhoto(dataUrl: string | null | undefined): string | null {
  if (!dataUrl) return null;
  const id = uid();
  try {
    localStorage.setItem(PHOTO + id, dataUrl);
  } catch {
    prunePhotos(readWork());
    localStorage.setItem(PHOTO + id, dataUrl);
  }
  update((w) => enqueue(w, { kind: "photo", id }));
  return "ph:" + id;
}

/** Where to show a photo from: the phone's copy if still here, otherwise the server. */
export function photoSrc(ref: string | null | undefined): string | null {
  if (!ref || typeof window === "undefined") return serverPhotoSrc(ref);
  if (ref.startsWith("data:")) return ref;
  return localStorage.getItem(PHOTO + ref.replace(/^ph:/, "")) ?? serverPhotoSrc(ref);
}
/** The server's copy (also what a server render shows). */
export function serverPhotoSrc(ref: string | null | undefined): string | null {
  if (!ref) return null;
  if (ref.startsWith("data:")) return ref;
  return `/api/photo/${encodeURIComponent(ref.replace(/^ph:/, ""))}`;
}

/** Frees space: drops the phone's copies of photos the server already has. */
function prunePhotos(w: Work) {
  const pending = new Set(w.outbox.filter((o) => o.kind === "photo").map((o) => (o as { id: string }).id));
  Object.keys(localStorage)
    .filter((k) => k.startsWith(PHOTO) && !pending.has(k.slice(PHOTO.length)))
    .forEach((k) => localStorage.removeItem(k));
}

/** Shrinks a camera photo to a ~100 KB JPEG data URL. */
export function readPhoto(file: File): Promise<string> {
  return new Promise((res, rej) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const max = 1000;
      const sc = Math.min(1, max / Math.max(img.width, img.height));
      const w = Math.round(img.width * sc);
      const h = Math.round(img.height * sc);
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      c.getContext("2d")!.drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(url);
      res(c.toDataURL("image/jpeg", 0.6));
    };
    img.onerror = rej;
    img.src = url;
  });
}

// ----- activity log with GPS -----
type Pos = { lat: number; lng: number; acc: number };
function getPos(): Promise<Pos | null> {
  return new Promise((res) => {
    if (!navigator.geolocation) return res(null);
    navigator.geolocation.getCurrentPosition(
      (p) => res({ lat: +p.coords.latitude.toFixed(6), lng: +p.coords.longitude.toFixed(6), acc: Math.round(p.coords.accuracy) }),
      () => res(null),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 },
    );
  });
}

export function log(type: string, data: Record<string, unknown> = {}) {
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const ts = new Date().toISOString();
  const ev = { ...data, pos: null as Pos | null, gps: "pending" };
  update((w) => enqueue(w, { kind: "event", id, ts, type, data: ev }));
  void getPos().then((pos) => {
    update((w) => enqueue(w, { kind: "event", id, ts, type, data: { ...ev, pos, gps: pos ? "ok" : "unavailable" } }));
  });
}

// ----- sync -----
let syncing = false;
let timer: ReturnType<typeof setTimeout> | null = null;
function scheduleSync() {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => void sync(), 700);
}

export async function sync(): Promise<void> {
  if (syncing || !navigator.onLine || readWork().outbox.length === 0) return;
  syncing = true;
  try {
    for (let n = 0; n < 100; n++) {
      const ob = readWork().outbox;
      if (!ob.length) break;
      // Photos one at a time (they are large), then the rest; the closing goes last so its
      // snapshot includes every delivery.
      const photo = ob.find((o) => o.kind === "photo");
      const rest = ob.filter((o) => o.kind !== "photo" && o.kind !== "eod");
      const batch: Op[] = photo ? [photo] : rest.length ? rest.slice(0, 40) : ob.filter((o) => o.kind === "eod").slice(0, 1);
      const payload = batch
        .map((o) => {
          if (o.kind !== "photo") return o;
          const data = localStorage.getItem(PHOTO + o.id);
          return data ? { ...o, data } : null;
        })
        .filter(Boolean);
      let r: Response;
      try {
        r = payload.length
          ? await fetch("/api/driver/sync", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ ops: payload }),
            })
          : new Response(JSON.stringify({ results: [] }));
      } catch {
        break; // no signal: try again later
      }
      if (r.status === 401 || r.status === 403) {
        update((w) => {
          w.lastError = r.status === 401 ? "sessionExpired" : "noAccess";
        });
        break;
      }
      if (!r.ok) {
        update((w) => {
          w.lastError = "needInternet";
        });
        break;
      }
      const { results } = (await r.json()) as { results: { qid: string; ok: boolean; error?: string }[] };
      const done = new Set(batch.map((o) => o.qid)); // sent; refused ones are dropped (the server copy wins)
      const refused = results.filter((x) => !x.ok).map((x) => x.error);
      update((w) => {
        w.outbox = w.outbox.filter((o) => !done.has(o.qid));
        w.lastError = refused.length ? `syncRefused:${refused[0]}` : null;
        for (const o of batch) {
          if (o.kind === "eod" && results.find((x) => x.qid === o.qid)?.ok) {
            w.eods[o.date] = { ...eodOf(w, o.date), locked: true };
          }
        }
      });
    }
  } finally {
    syncing = false;
  }
}

let started = false;
/** Keeps trying to send the outbox: now, every 30 s and whenever the phone gets signal again. */
export function startSync() {
  if (started) return;
  started = true;
  window.addEventListener("online", () => void sync());
  setInterval(() => void sync(), 30000);
  void sync();
}

/** After a refresh: take the server's copy unless this phone still has unsent changes for it. */
export function mergeServer(d: DriverData) {
  update((w) => {
    if (w.user && w.user !== d.me.username) {
      Object.assign(w, empty()); // a different driver on this phone
    }
    w.user = d.me.username;
    const pendingStops = new Set(w.outbox.filter((o) => o.kind === "stop").map((o) => (o as { invoiceNo: string }).invoiceNo));
    const pendingEod = new Set(w.outbox.filter((o) => o.kind === "eod").map((o) => (o as { date: string }).date));
    for (const [no, st] of Object.entries(d.stops ?? {})) {
      if (!pendingStops.has(no)) w.stops[no] = st;
    }
    for (const [date, e] of Object.entries(d.eods ?? {})) {
      if (e.locked || !pendingEod.has(date)) {
        w.eods[date] = {
          draft: e.input,
          locked: e.locked,
          submitted: e.locked,
          submittedAt: e.submittedAt,
          float: e.float,
          report: e.report,
        };
      }
    }
    // Keep only the days the driver can still see.
    const keep = new Set(d.dates);
    for (const date of Object.keys(w.eods)) if (!keep.has(date) && !pendingEod.has(date)) delete w.eods[date];
    const visible = new Set(d.invoices.map((i) => i.no));
    for (const no of Object.keys(w.stops)) if (!visible.has(no) && !pendingStops.has(no)) delete w.stops[no];
  });
}
