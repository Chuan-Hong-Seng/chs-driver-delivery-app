"use server";

import { refresh } from "next/cache";
import type { PoolClient } from "pg";
import { requireUser } from "@/lib/auth";
import { getPool } from "@/lib/db";
import { r2 } from "@/lib/format";
import { findInvoice } from "@/lib/invoices";
import { blankStop, METHODS, REASONS, type EodInput, type Method, type Reason, type StopData } from "@/lib/stop";
import { cleanEod, getDriver, saveSnapshot } from "@/lib/work";

// Admin-only changes. Every amendment keeps the old and new value in the amendments table.
export type AdminState = { error?: string; ok?: string } | null;

const isDate = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d);

export async function saveFloat(_prev: AdminState, form: FormData): Promise<AdminState> {
  const me = await requireUser("admin");
  const float = r2(Math.max(0, parseFloat(String(form.get("float") ?? "")) || 0));
  await getPool().query("update settings set data = jsonb_set(data, '{float}', to_jsonb($1::numeric)) where id = 1", [float]);
  await logAdmin(me.username, "settings", { float });
  refresh();
  return { ok: "saved" };
}

/** Admin changes what a driver recorded for one delivery. */
export async function amendStop(_prev: AdminState, form: FormData): Promise<AdminState> {
  const me = await requireUser("admin");
  const driverName = String(form.get("driver") ?? "");
  const invoiceNo = String(form.get("invoice") ?? "");
  const note = String(form.get("note") ?? "").trim();
  if (!note) return { error: "needAmendNote" };
  const driver = await getDriver(driverName);
  const inv = await findInvoice(invoiceNo);
  if (!driver || !inv || inv.shipVia !== driver.shipVia) return { error: "notFound" };

  let input: StopData;
  try {
    input = JSON.parse(String(form.get("data") ?? "{}"));
  } catch {
    return { error: "badAmount" };
  }
  const lineIds = new Set(inv.lines.map((l) => l.id));
  const after: StopData = {
    ...blankStop(),
    status: input.status === "done" ? "done" : "open",
    rejections: Object.fromEntries(
      Object.entries(input.rejections ?? {})
        .filter(([id, r]) => lineIds.has(id) && Number(r.qty) > 0)
        .map(([id, r]) => {
          const max = inv.lines.find((l) => l.id === id)!.qty;
          return [
            id,
            {
              qty: Math.min(max, Number(r.qty)),
              reason: (REASONS as readonly string[]).includes(r.reason) ? (r.reason as Reason) : "other",
              note: String(r.note ?? "").slice(0, 300),
              photo: r.photo ?? null,
              at: r.at,
            },
          ];
        }),
    ),
    cn: (input.cn ?? [])
      .map((c) => ({ no: String(c.no), amount: r2(Number(c.amount) || 0) }))
      .filter((c) => c.no && c.amount > 0),
    payments: (input.payments ?? [])
      .map((p) => ({
        method: ((METHODS as readonly string[]).includes(p.method) ? p.method : "cash") as Method,
        amount: r2(Number(p.amount) || 0),
        ref: String(p.ref ?? "").slice(0, 100),
        photo: p.photo ?? null,
        at: p.at,
      }))
      .filter((p) => p.amount > 0),
    signature: input.signature ?? null,
    completedAt: input.completedAt ?? (input.status === "done" ? new Date().toISOString() : undefined),
    updatedAt: new Date().toISOString(),
    amended: true,
  };

  await inTransaction(async (db) => {
    const { rows } = await db.query("select data from stops where invoice_no = $1 for update", [inv.no]);
    const before = rows[0]?.data ?? null;
    await db.query(
      `insert into stops (invoice_no, driver, inv_date, data, updated_at) values ($1, $2, $3, $4, now())
     on conflict (invoice_no) do update set driver = excluded.driver, inv_date = excluded.inv_date, data = excluded.data, updated_at = now()`,
      [inv.no, driver.username, inv.date, JSON.stringify(after)],
    );
    await db.query(
      "insert into amendments (driver, date, target, ref, before, after, note, by_user) values ($1, $2, 'stop', $3, $4, $5, $6, $7)",
      [driver.username, inv.date, inv.no, before ? JSON.stringify(before) : null, JSON.stringify(after), note, me.username],
    );
    await db.query("update eod_reports set data = data || '{\"amended\": true}'::jsonb where driver = $1 and date = $2", [
      driver.username,
      inv.date,
    ]);
  });
  await saveSnapshotIfClosed(driverName, inv.date);
  refresh();
  return { ok: "saved" };
}

/** Admin changes a driver's closing: cash count, expenses, reason or float. */
export async function amendEod(_prev: AdminState, form: FormData): Promise<AdminState> {
  const me = await requireUser("admin");
  const driverName = String(form.get("driver") ?? "");
  const date = String(form.get("date") ?? "");
  const note = String(form.get("note") ?? "").trim();
  if (!note) return { error: "needAmendNote" };
  if (!isDate(date)) return { error: "notFound" };
  const driver = await getDriver(driverName);
  if (!driver) return { error: "notFound" };

  let input: EodInput;
  try {
    input = cleanEod(JSON.parse(String(form.get("data") ?? "{}")));
  } catch {
    return { error: "badAmount" };
  }
  const float = r2(Math.max(0, parseFloat(String(form.get("float") ?? "")) || 0));
  const found = await inTransaction(async (db) => {
    const { rows } = await db.query("select data from eod_reports where driver = $1 and date = $2 for update", [
      driver.username,
      date,
    ]);
    if (!rows[0]) return false;
    const before = { input: rows[0].data.input, float: rows[0].data.float };
    const after = { input, float };
    await db.query(`update eod_reports set data = data || $3::jsonb, updated_at = now() where driver = $1 and date = $2`, [
      driver.username,
      date,
      JSON.stringify({ input, float, amended: true }),
    ]);
    await db.query(
      "insert into amendments (driver, date, target, ref, before, after, note, by_user) values ($1, $2::date, 'eod', $2::text, $3, $4, $5, $6)",
      [driver.username, date, JSON.stringify(before), JSON.stringify(after), note, me.username],
    );
    return true;
  });
  if (!found) return { error: "notClosedYet" };
  await saveSnapshot(driver, date);
  refresh();
  return { ok: "saved" };
}

/** Warehouse tick on the returns list. */
export async function setReturnCheck(date: string, key: string, checked: boolean) {
  const me = await requireUser("admin");
  if (!isDate(date)) return;
  await getPool().query(
    `insert into return_checks (date, key, checked, by_user, at) values ($1, $2, $3, $4, now())
     on conflict (date, key) do update set checked = excluded.checked, by_user = excluded.by_user, at = now()`,
    [date, key.slice(0, 200), checked, me.username],
  );
  refresh();
}

/** Runs the writes of one amendment together: all saved, or none. */
async function inTransaction<T>(fn: (db: PoolClient) => Promise<T>): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query("begin");
    const out = await fn(client);
    await client.query("commit");
    return out;
  } catch (e) {
    await client.query("rollback");
    throw e;
  } finally {
    client.release();
  }
}

async function saveSnapshotIfClosed(driverName: string, date: string) {
  const { rows } = await getPool().query("select locked from eod_reports where driver = $1 and date = $2", [driverName, date]);
  if (!rows[0]?.locked) return;
  const driver = await getDriver(driverName);
  if (driver) await saveSnapshot(driver, date);
}

async function logAdmin(username: string, type: string, data: Record<string, unknown>) {
  await getPool().query("insert into events (id, username, ts, type, data) values ($1, $2, now(), $3, $4)", [
    `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    username,
    type,
    JSON.stringify(data),
  ]);
}
