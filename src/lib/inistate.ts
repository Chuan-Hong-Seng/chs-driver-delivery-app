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

async function post<T>(path: string, body: Row): Promise<T> {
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
    throw new Error(`Inistate ${res.status} on ${path}: ${msg.slice(0, 200)}`);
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

/** Full entries for the summaries: from the Neon copy when unchanged, otherwise downloaded (one at a time). */
async function loadEntries(moduleId: string, list: Summary[]): Promise<Row[]> {
  if (list.length === 0) return [];
  const pool = getPool();
  const ids = list.map((s) => String(s.id));
  const { rows: saved } = await pool.query<{ entry_id: string; updated_at: string; data: Row }>(
    "select entry_id, updated_at, data from inistate_entries where module_id = $1 and entry_id = any($2)",
    [moduleId, ids],
  );
  const byId = new Map(saved.map((r) => [r.entry_id, r]));
  const out: Row[] = [];
  for (const s of list) {
    const id = String(s.id);
    const stamp = str(s.audit?.updatedDate) || str(s.date);
    const hit = byId.get(id);
    if (hit && hit.updated_at === stamp) {
      out.push(hit.data);
      continue;
    }
    const data = await viewEntry(moduleId, id);
    await pool.query(
      `insert into inistate_entries (module_id, entry_id, updated_at, data) values ($1, $2, $3, $4)
       on conflict (module_id, entry_id) do update set updated_at = excluded.updated_at, data = excluded.data, fetched_at = now()`,
      [moduleId, id, stamp, JSON.stringify(data)],
    );
    out.push(data);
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

/** Posted invoices for one Ship Via on the given days (YYYY-MM-DD, Singapore). */
export async function fetchInvoices(shipVia: string, days: string[]): Promise<Invoice[]> {
  if (!shipVia) return [];
  const sorted = [...days].sort();
  const found = await listAll(INVOICES, [
    { field: "Ship Via", operator: "is", payload: shipVia },
    {
      field: "Document Date",
      operator: "between",
      payload: { startDate: `${sorted[0]}T00:00:00+08:00`, endDate: `${sorted[sorted.length - 1]}T23:59:59+08:00` },
    },
  ]);
  const posted = found.filter((s) => !s.state?.name || s.state.name === "Posted");
  const data = await loadEntries(INVOICES.moduleId, posted);
  const full = posted.map((s, i) => mapInvoice(s, data[i]));
  // Check again here in case a filter is ignored.
  return full.filter((i) => i.shipVia === shipVia && days.includes(i.date));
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
