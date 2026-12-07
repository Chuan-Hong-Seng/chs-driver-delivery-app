import "server-only";
import { getPool } from "@/lib/db";
import { invoicesForDay } from "@/lib/invoices";
import { cashCheck, summarizeDay, type ReturnRow, type StopData, type Totals } from "@/lib/stop";
import type { Invoice } from "@/lib/types";
import { getDrivers, getSettings, type StoredEod } from "@/lib/work";

export const safeDecode = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

export const isDate = (d: string | undefined): d is string => !!d && /^\d{4}-\d{2}-\d{2}$/.test(d);

type Pos = { lat: number; lng: number; acc: number } | null;
export type LastEvent = { ts: string; type: string; data: Record<string, unknown> & { pos?: Pos } };

export type DriverCard = {
  username: string;
  code: string | null;
  shipVia: string;
  phone: string | null;
  invoices: number;
  delivered: number;
  tot: Totals;
  returns: number;
  closed: boolean;
  diff: number | null;
  amended: boolean;
  last: LastEvent | null;
};

/** One card per driver for the admin dashboard. */
export async function dashboard(date: string): Promise<{ cards: DriverCard[]; float: number }> {
  const db = getPool();
  const [drivers, invoices, settings, stopRows, eodRows, lastRows] = await Promise.all([
    getDrivers(),
    invoicesForDay(date),
    getSettings(),
    db.query("select invoice_no, data from stops where inv_date = $1", [date]),
    db.query("select driver, data, locked from eod_reports where date = $1", [date]),
    db.query(
      `select distinct on (username) username, ts, type, data from events
        where ts >= ($1::date - interval '1 day') and ts < ($1::date + interval '2 day')
        order by username, ts desc`,
      [date],
    ),
  ]);
  const stops: Record<string, StopData> = Object.fromEntries(stopRows.rows.map((r) => [r.invoice_no, r.data]));
  const eods = new Map(eodRows.rows.map((r) => [r.driver as string, { data: r.data as StoredEod, locked: r.locked as boolean }]));
  const last = new Map(
    lastRows.rows.map((r) => [r.username as string, { ts: new Date(r.ts).toISOString(), type: r.type, data: r.data } as LastEvent]),
  );
  const byShip = new Map<string, Invoice[]>();
  for (const i of invoices) byShip.set(i.shipVia, [...(byShip.get(i.shipVia) ?? []), i]);

  const cards = drivers.map((d) => {
    const mine = byShip.get(d.shipVia) ?? [];
    const s = summarizeDay(mine, stops);
    const eod = eods.get(d.username);
    const diff = eod ? cashCheck(eod.data.input, s.tot.cash, eod.data.float).diff : null;
    return {
      ...d,
      invoices: mine.length,
      delivered: s.rows.length,
      tot: s.tot,
      returns: s.returns.length,
      closed: !!eod?.locked,
      diff,
      amended: !!eod?.data.amended || s.rows.some((r) => r.amended),
      last: last.get(d.username) ?? null,
    };
  });
  return { cards, float: settings.float };
}

export type Amendment = {
  id: string;
  target: "stop" | "eod";
  ref: string;
  before: unknown;
  after: unknown;
  note: string;
  by: string;
  at: string;
};
export async function amendmentsFor(driver: string, date: string): Promise<Amendment[]> {
  const { rows } = await getPool().query(
    "select id, target, ref, before, after, note, by_user, at from amendments where driver = $1 and date = $2 order by at desc",
    [driver, date],
  );
  return rows.map((r) => ({
    id: String(r.id),
    target: r.target,
    ref: r.ref,
    before: r.before,
    after: r.after,
    note: r.note,
    by: r.by_user,
    at: new Date(r.at).toISOString(),
  }));
}

export async function eventsFor(username: string, date: string): Promise<LastEvent[]> {
  const { rows } = await getPool().query(
    `select ts, type, data from events
      where username = $1 and (ts at time zone 'Asia/Singapore')::date = $2::date
      order by ts desc limit 500`,
    [username, date],
  );
  return rows.map((r) => ({ ts: new Date(r.ts).toISOString(), type: r.type, data: r.data }));
}

export type WarehouseReturn = ReturnRow & { driver: string; checked: boolean; checkedBy: string | null };
/** Every driver's returns for one day, with the warehouse ticks. */
export async function returnsForDay(date: string): Promise<WarehouseReturn[]> {
  const db = getPool();
  const [drivers, invoices, stopRows, checks] = await Promise.all([
    getDrivers(),
    invoicesForDay(date),
    db.query("select invoice_no, data from stops where inv_date = $1", [date]),
    db.query("select key, checked, by_user from return_checks where date = $1", [date]),
  ]);
  const stops: Record<string, StopData> = Object.fromEntries(stopRows.rows.map((r) => [r.invoice_no, r.data]));
  const chk = new Map(checks.rows.map((r) => [r.key as string, r]));
  const out: WarehouseReturn[] = [];
  for (const d of drivers) {
    const mine = invoices.filter((i) => i.shipVia === d.shipVia);
    for (const r of summarizeDay(mine, stops).returns) {
      const c = chk.get(r.key);
      out.push({ ...r, driver: d.username, checked: !!c?.checked, checkedBy: c?.by_user ?? null });
    }
  }
  return out;
}
