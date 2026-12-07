import "server-only";
import { getPool } from "@/lib/db";
import type { CreditNote, Invoice } from "@/lib/types";

// Inistate REST API, read-only (nothing is ever written back).
// Key: Inistate → Account → Integration → API key, stored as INISTATE_API_KEY.
//
// How it works (checked against the live API):
// - POST /api/workspace/list needs a listingId (saved view); it returns summaries only
//   ({ data: { list: [{ id, documentId, date, state: { name }, extension }], totalItems } }).
// - POST /api/activity/form with activityId "view" returns one entry in full under
//   data.classificationForm.default, keyed by internal field names (debtor, shipVia, lines…).
// - Requests must go one at a time: parallel calls with the same key fail (HTTP 500), and
//   each "view" takes ~5 s. Full entries are therefore kept in Neon (inistate_entries) and
//   downloaded again only when the list shows a newer audit.updatedDate.
const BASE = process.env.INISTATE_API_URL || "https://api.inistate.com";
const WORKSPACE = process.env.INISTATE_WORKSPACE_ID || "13385";
const INVOICES = { moduleId: "64686", listingId: "iv-open" }; // Invoices → Posted
const CN_BALANCES = { moduleId: "64701", listingId: "nb-unapplied" }; // Credit Note Balances → Unapplied

export function inistateEnabled(): boolean {
  return Boolean(process.env.INISTATE_API_KEY);
}

type Row = Record<string, unknown>;
type Summary = {
  id: string;
  documentId: string;
  date?: string;
  state?: { name?: string };
  audit?: { updatedDate?: string };
};
type FilterItem = Row;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Retries a 5xx a few times: Inistate fails when two requests with the same key overlap
 * (e.g. the preload job and a driver's refresh). */
async function post<T>(path: string, body: Row): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await postOnce<T>(path, body);
    } catch (err) {
      const retry = err instanceof InistateError && err.status >= 500 && attempt < 3;
      if (!retry) throw err;
      await sleep(1500 * (attempt + 1));
    }
  }
}

class InistateError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

async function postOnce<T>(path: string, body: Row): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    method: "POST",
    headers: {
      Authorization: `fsk ${process.env.INISTATE_API_KEY}`,
      wsId: WORKSPACE,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify(body),
    cache: "no-store",
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) {
    const msg = await res.text().catch(() => "");
    throw new InistateError(res.status, `Inistate ${res.status} on ${path}: ${msg.slice(0, 200)}`);
  }
  const json = (await res.json()) as { data?: T } & T;
  return (json.data ?? json) as T;
}

async function listAll(view: { moduleId: string; listingId: string }, items: FilterItem[]): Promise<Summary[]> {
  const out: Summary[] = [];
  const pageSize = 200;
  for (let page = 0; page < 10; page++) {
    const d = await post<{ list?: Summary[]; totalItems?: number }>("/api/workspace/list", {
      ...view,
      currentPage: page,
      pageSize,
      filters: { items },
    });
    const list = d.list ?? [];
    out.push(...list);
    if (list.length < pageSize || out.length >= (d.totalItems ?? 0)) break;
  }
  return out;
}

async function viewEntry(moduleId: string, entryId: string): Promise<Row> {
  const d = await post<{ classificationForm?: { default?: Row } }>("/api/activity/form", {
    moduleId,
    activityId: "view",
    entryId,
  });
  return d.classificationForm?.default ?? {};
}

const stampOf = (s: Summary) => str(s.audit?.updatedDate) || str(s.date);

async function savedEntries(moduleId: string, ids: string[]) {
  const { rows: saved } = await getPool().query<{ entry_id: string; updated_at: string; data: Row; document_id: string | null }>(
    "select entry_id, updated_at, data, document_id from inistate_entries where module_id = $1 and entry_id = any($2)",
    [moduleId, ids],
  );
  return new Map(saved.map((r) => [r.entry_id, r]));
}

async function download(moduleId: string, s: Summary): Promise<Row> {
  const data = await viewEntry(moduleId, String(s.id));
  await getPool().query(
    `insert into inistate_entries (module_id, entry_id, updated_at, data, document_id) values ($1, $2, $3, $4, $5)
     on conflict (module_id, entry_id) do update
       set updated_at = excluded.updated_at, data = excluded.data, document_id = excluded.document_id, fetched_at = now()`,
    [moduleId, String(s.id), stampOf(s), JSON.stringify(data), str(s.documentId)],
  );
  return data;
}

/** Full entries for the summaries: from the Neon copy when unchanged, otherwise downloaded (one at a time). */
async function loadEntries(moduleId: string, list: Summary[]): Promise<Row[]> {
  if (list.length === 0) return [];
  const byId = await savedEntries(moduleId, list.map((s) => String(s.id)));
  // Copies saved before document_id existed: fill it in from the list.
  const missing = list.filter((s) => byId.has(String(s.id)) && !byId.get(String(s.id))?.document_id);
  if (missing.length) {
    await getPool().query(
      `update inistate_entries e set document_id = v.doc
         from unnest($2::text[], $3::text[]) as v(id, doc)
        where e.module_id = $1 and e.entry_id = v.id`,
      [moduleId, missing.map((s) => String(s.id)), missing.map((s) => str(s.documentId))],
    );
  }
  const out: Row[] = [];
  for (const s of list) {
    const hit = byId.get(String(s.id));
    out.push(hit && hit.updated_at === stampOf(s) ? hit.data : await download(moduleId, s));
  }
  return out;
}

const str = (v: unknown) => (v == null ? "" : String(v).trim());
const num = (v: unknown) => {
  const n = typeof v === "number" ? v : parseFloat(str(v));
  return Number.isFinite(n) ? n : 0;
};
/** "2026-12-08T00:00:00.000+08:00" → "2026-12-08" (Inistate stores Singapore time). */
const day = (v: unknown) => str(v).slice(0, 10);
const four = (f: Row, prefix: string) => [1, 2, 3, 4].map((i) => str(f[`${prefix}${i}`])).filter(Boolean);
const rows = (v: unknown) => (Array.isArray(v) ? (v as Row[]) : []);

export function mapInvoice(s: Summary, f: Row): Invoice {
  const delivery = four(f, "deliveryAddress");
  return {
    no: str(s.documentId),
    date: day(f.docDate ?? s.date),
    shipVia: str(f.shipVia),
    customerCode: str(f.debtor),
    customerName: str(f.debtorName),
    phone: str(f.deliveryPhone) || str(f.phone),
    attention: str(f.deliveryContact) || str(f.attention),
    email: str(f.emailAddress),
    address: delivery.length ? delivery : four(f, "invoiceAddress"),
    terms: str(f.terms),
    total: num(f.total),
    totalEx: num(f.totalExTax),
    tax: num(f.tax),
    lines: rows(f.lines).map((l, i) => ({
      id: str(l.id) || String(i),
      code: str(l.itemCode),
      d1: str(l.description),
      d2: str(l.furtherDescription),
      qty: num(l.qty),
      uom: str(l.uom),
      price: num(l.unitPrice),
      sub: num(l.subTotal),
    })),
  };
}

export function mapCreditNote(s: Summary, f: Row): CreditNote {
  const reason = str(f.reason) || str(f.description);
  return {
    no: str(s.documentId),
    customerCode: str(f.partyCode),
    date: day(s.date),
    reason,
    unapplied: num(f.unapplied),
    kind: /discount|折扣|rebate|price/i.test(reason) ? "discount" : "return",
    // Credit Note Balances carry account lines (description + amount), not item quantities.
    lines: rows(f.lines).map((l) => ({ code: "", d1: str(l.description), qty: 0, uom: "", sub: num(l.amount) })),
  };
}

function dateRange(days: string[]): FilterItem {
  const sorted = [...days].sort();
  return {
    field: "Document Date",
    operator: "between",
    payload: { startDate: `${sorted[0]}T00:00:00+08:00`, endDate: `${sorted[sorted.length - 1]}T23:59:59+08:00` },
  };
}

export type PreloadResult = { total: number; upToDate: number; downloaded: number; remaining: number; ms: number };

/**
 * Downloads the drivers' (Ship Via "D …") posted invoices for the given days that are not in
 * the Neon copy yet or changed since, until the time budget runs out. The next run continues.
 */
export async function preloadInvoices(days: string[], budgetMs: number): Promise<PreloadResult> {
  const t0 = Date.now();
  const found = await listAll(INVOICES, [{ field: "Ship Via", operator: "startsWith", payload: "D " }, dateRange(days)]);
  const posted = found.filter((s) => !s.state?.name || s.state.name === "Posted");
  const byId = await savedEntries(INVOICES.moduleId, posted.map((s) => String(s.id)));
  const todo = posted.filter((s) => byId.get(String(s.id))?.updated_at !== stampOf(s));
  let downloaded = 0;
  for (const s of todo) {
    if (Date.now() - t0 > budgetMs) break;
    await download(INVOICES.moduleId, s);
    downloaded++;
  }
  // Old copies are no longer needed: drivers only see today and tomorrow.
  await getPool().query("delete from inistate_entries where fetched_at < now() - interval '30 days'");
  return {
    total: posted.length,
    upToDate: posted.length - todo.length,
    downloaded,
    remaining: todo.length - downloaded,
    ms: Date.now() - t0,
  };
}

/** Posted invoices for one Ship Via on the given days (YYYY-MM-DD, Singapore). */
export async function fetchInvoices(shipVia: string, days: string[]): Promise<Invoice[]> {
  if (!shipVia) return [];
  const found = await listAll(INVOICES, [{ field: "Ship Via", operator: "is", payload: shipVia }, dateRange(days)]);
  const posted = found.filter((s) => !s.state?.name || s.state.name === "Posted");
  const data = await loadEntries(INVOICES.moduleId, posted);
  const full = posted.map((s, i) => mapInvoice(s, data[i]));
  // Check again here in case a filter is ignored.
  return full.filter((i) => i.shipVia === shipVia && days.includes(i.date));
}

/** Posted invoices of all drivers (Ship Via "D …") on the given days. */
export async function fetchAllDriverInvoices(days: string[]): Promise<Invoice[]> {
  const found = await listAll(INVOICES, [{ field: "Ship Via", operator: "startsWith", payload: "D " }, dateRange(days)]);
  const posted = found.filter((s) => !s.state?.name || s.state.name === "Posted");
  const data = await loadEntries(INVOICES.moduleId, posted);
  return posted.map((s, i) => mapInvoice(s, data[i])).filter((i) => days.includes(i.date));
}

/** An invoice from the Neon copy by its number (no Inistate call), or null if it was never loaded. */
export async function findCachedInvoice(no: string): Promise<Invoice | null> {
  const { rows } = await getPool().query<{ data: Row }>(
    "select data from inistate_entries where module_id = $1 and document_id = $2 order by fetched_at desc limit 1",
    [INVOICES.moduleId, no],
  );
  return rows[0] ? mapInvoice({ id: "", documentId: no }, rows[0].data) : null;
}

/** Unapplied credit notes of the given customers. */
export async function fetchCreditNotes(customerCodes: Set<string>): Promise<CreditNote[]> {
  if (customerCodes.size === 0) return [];
  const found = await listAll(CN_BALANCES, [
    {
      type: "or",
      items: [...customerCodes].map((code) => ({ field: "Customer Code", operator: "is", payload: code })),
    },
  ]);
  const issued = found.filter((s) => !s.state?.name || s.state.name === "Issued");
  const data = await loadEntries(CN_BALANCES.moduleId, issued);
  const full = issued.map((s, i) => mapCreditNote(s, data[i]));
  return full.filter((c) => customerCodes.has(c.customerCode) && c.unapplied > 0);
}
