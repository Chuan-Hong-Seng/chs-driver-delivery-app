import "server-only";
import { getPool } from "@/lib/db";
import { findInvoice, invoicesFor } from "@/lib/invoices";
import { blankEod, cashCheck, summarizeDay, type DayReport, type EodInput, type StopData } from "@/lib/stop";

// Drivers' saved work (stops, closings, photos, activity) and the day reports built from it.

export type Settings = { float: number };
export async function getSettings(): Promise<Settings> {
  const { rows } = await getPool().query("select data from settings where id = 1");
  return { float: Number(rows[0]?.data?.float) || 0 };
}

export type Driver = { username: string; code: string | null; shipVia: string; phone: string | null };
export async function getDrivers(): Promise<Driver[]> {
  const { rows } = await getPool().query(
    "select username, code, ship_via, phone from app_users where role = 'driver' and active order by code nulls last, username",
  );
  return rows.map((r) => ({ username: r.username, code: r.code, shipVia: r.ship_via, phone: r.phone }));
}
export async function getDriver(username: string): Promise<Driver | null> {
  return (await getDrivers()).find((d) => d.username === username) ?? null;
}

export async function stopsFor(driver: string, dates: string[]): Promise<Record<string, StopData>> {
  const { rows } = await getPool().query(
    "select invoice_no, data from stops where driver = $1 and inv_date = any($2::date[])",
    [driver, dates],
  );
  return Object.fromEntries(rows.map((r) => [r.invoice_no, r.data as StopData]));
}

/** What eod_reports.data holds once a driver closes the day. */
export type StoredEod = { input: EodInput; float: number; submittedAt: string; amended?: boolean; report?: DayReport };
export type EodRow = { driver: string; date: string; data: StoredEod; locked: boolean; updatedAt: string };

export async function eodsFor(driver: string, dates: string[]): Promise<Record<string, EodRow>> {
  const { rows } = await getPool().query(
    `select driver, to_char(date, 'YYYY-MM-DD') as date, data, locked, updated_at
       from eod_reports where driver = $1 and date = any($2::date[])`,
    [driver, dates],
  );
  return Object.fromEntries(
    rows.map((r) => [
      r.date,
      { driver: r.driver, date: r.date, data: r.data, locked: r.locked, updatedAt: new Date(r.updated_at).toISOString() },
    ]),
  );
}

/** Builds a driver's day report from their invoices and saved stops, plus the closing if submitted. */
export async function buildDayReport(driver: Driver, date: string): Promise<DayReport> {
  const [invoices, stops, eods, settings] = await Promise.all([
    invoicesFor(driver.shipVia, [date]),
    stopsFor(driver.username, [date]),
    eodsFor(driver.username, [date]),
    getSettings(),
  ]);
  const summary = summarizeDay(invoices, stops);
  const eod = eods[date];
  const base: DayReport = {
    ...summary,
    driver: driver.username,
    code: driver.code,
    date,
    locked: !!eod?.locked,
    float: eod ? eod.data.float : settings.float,
    input: eod ? eod.data.input : null,
    submittedAt: eod ? eod.data.submittedAt : null,
    amended: !!eod?.data.amended || summary.rows.some((r) => r.amended),
  };
  if (!eod) return base;
  return { ...base, ...cashCheck(eod.data.input, summary.tot.cash, eod.data.float) };
}

/** Re-saves the report snapshot of a closed day (after the driver closes it or admin amends it). */
export async function saveSnapshot(driver: Driver, date: string): Promise<DayReport> {
  const report = await buildDayReport(driver, date);
  await getPool().query(
    "update eod_reports set data = jsonb_set(data, '{report}', $3::jsonb), updated_at = now() where driver = $1 and date = $2",
    [driver.username, date, JSON.stringify(report)],
  );
  return report;
}

/** The report shown to admin and in the PDF: the saved snapshot of a closed day, otherwise live figures. */
export async function getDayReport(driver: Driver, date: string): Promise<DayReport> {
  const eods = await eodsFor(driver.username, [date]);
  const snap = eods[date]?.locked ? eods[date].data.report : undefined;
  return snap ?? buildDayReport(driver, date);
}

// ----- sync from the phone -----
export type SyncOp =
  | { qid: string; kind: "stop"; invoiceNo: string; data: StopData }
  | { qid: string; kind: "event"; id: string; ts: string; type: string; data: Record<string, unknown> }
  | { qid: string; kind: "photo"; id: string; data: string }
  | { qid: string; kind: "eod"; date: string; data: EodInput };
export type SyncResult = { qid: string; ok: boolean; error?: string };

const MAX_PHOTO = 1_500_000; // characters of a data URL (~1 MB)

export async function applyOps(driver: Driver, ops: SyncOp[]): Promise<SyncResult[]> {
  const db = getPool();
  const out: SyncResult[] = [];
  for (const op of ops) {
    try {
      if (op.kind === "photo") {
        if (typeof op.data !== "string" || !op.data.startsWith("data:image/") || op.data.length > MAX_PHOTO) {
          throw new Error("bad_photo");
        }
        await db.query("insert into photos (id, username, data) values ($1, $2, $3) on conflict (id) do nothing", [
          op.id,
          driver.username,
          op.data,
        ]);
      } else if (op.kind === "event") {
        await db.query(
          `insert into events (id, username, ts, type, data) values ($1, $2, $3, $4, $5)
           on conflict (id) do update set data = excluded.data`,
          [op.id, driver.username, op.ts, String(op.type).slice(0, 40), JSON.stringify(op.data ?? {})],
        );
      } else if (op.kind === "stop") {
        const inv = await findInvoice(op.invoiceNo);
        if (!inv || inv.shipVia !== driver.shipVia) throw new Error("not_your_invoice");
        if (await isLocked(driver.username, inv.date)) throw new Error("day_locked");
        const data: StopData = { ...op.data, amended: undefined };
        await db.query(
          `insert into stops (invoice_no, driver, inv_date, data, updated_at) values ($1, $2, $3, $4, now())
           on conflict (invoice_no) do update
             set driver = excluded.driver, inv_date = excluded.inv_date, data = excluded.data, updated_at = now()`,
          [inv.no, driver.username, inv.date, JSON.stringify(data)],
        );
      } else if (op.kind === "eod") {
        if (await isLocked(driver.username, op.date)) throw new Error("day_locked");
        const input = cleanEod(op.data);
        const { float } = await getSettings();
        const stored: StoredEod = { input, float, submittedAt: new Date().toISOString() };
        await db.query(
          `insert into eod_reports (driver, date, data, locked, updated_at) values ($1, $2, $3, true, now())
           on conflict (driver, date) do update set data = excluded.data, locked = true, updated_at = now()`,
          [driver.username, op.date, JSON.stringify(stored)],
        );
        await saveSnapshot(driver, op.date);
      } else {
        throw new Error("bad_op");
      }
      out.push({ qid: op.qid, ok: true });
    } catch (e) {
      out.push({ qid: op.qid, ok: false, error: e instanceof Error ? e.message : "error" });
    }
  }
  return out;
}

async function isLocked(driver: string, date: string) {
  const { rows } = await getPool().query("select locked from eod_reports where driver = $1 and date = $2", [driver, date]);
  return !!rows[0]?.locked;
}

export function cleanEod(d: Partial<EodInput> | undefined): EodInput {
  const e = { ...blankEod(), ...(d ?? {}) };
  const denoms: Record<string, number> = {};
  for (const [k, v] of Object.entries(e.denoms ?? {})) {
    const n = Math.max(0, Math.floor(Number(v) || 0));
    if (n) denoms[k] = n;
  }
  return {
    denoms,
    expenses: (e.expenses ?? [])
      .map((x) => ({
        desc: String(x.desc ?? "").slice(0, 200),
        amount: Math.round((Number(x.amount) || 0) * 100) / 100,
        photo: x.photo ?? null,
      }))
      .filter((x) => x.desc && x.amount > 0),
    reason: String(e.reason ?? "").slice(0, 2000),
  };
}
