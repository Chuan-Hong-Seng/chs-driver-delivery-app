import "server-only";
import type { CreditNote, Invoice } from "@/lib/types";

// Inistate REST API (read-only use: nothing is ever written back).
// Key: Inistate → Account → Integration → API key, stored as INISTATE_API_KEY.
const BASE = process.env.INISTATE_API_URL || "https://api.inistate.com";
const WORKSPACE = process.env.INISTATE_WORKSPACE_ID || "13385";
const MODULE_INVOICES = "64686"; // "Invoices"
const MODULE_CN_BALANCES = "64701"; // "Credit Note Balances"

export function inistateEnabled(): boolean {
  return Boolean(process.env.INISTATE_API_KEY);
}

type Entry = {
  entryId?: string | number;
  documentId?: string;
  state?: string;
  date?: string;
  data?: Record<string, unknown>;
  [k: string]: unknown;
};

type Row = Record<string, unknown>;

/** POST /api/workspace/list (official spec: app.swaggerhub.com/apis/Inistate/InistateAPI/1.0.0). */
export async function list(body: Record<string, unknown>): Promise<Entry[]> {
  const out: Entry[] = [];
  const pageSize = 500;
  for (let page = 0; page < 20; page++) {
    const res = await fetch(`${BASE}/api/workspace/list`, {
      method: "POST",
      headers: {
        Authorization: `fsk ${process.env.INISTATE_API_KEY}`,
        wsId: WORKSPACE,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({ ...body, currentPage: page, pageSize }),
      cache: "no-store",
      signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) throw new Error(`Inistate ${res.status} on module ${body.moduleId}`);
    const json = (await res.json()) as { list?: Entry[]; totalPages?: number };
    const items = json.list ?? [];
    out.push(...items);
    const totalPages = json.totalPages ?? 1;
    if (items.length < pageSize || page + 1 >= totalPages) break;
  }
  return out;
}

// Entries come either as {documentId, state, data: {...}} or flat; read both.
function fields(e: Entry): Row {
  return { ...e, ...(e.data ?? {}) };
}
const str = (v: unknown) => (v == null ? "" : String(v).trim());
const num = (v: unknown) => {
  const n = typeof v === "number" ? v : parseFloat(str(v));
  return Number.isFinite(n) ? n : 0;
};
/** "2026-12-08T00:00:00.000+08:00" → "2026-12-08" (dates are stored in Singapore time). */
const day = (v: unknown) => str(v).slice(0, 10);

function pick(f: Row, prefix: string): string[] {
  return [1, 2, 3, 4].map((i) => str(f[`${prefix} ${i}`])).filter(Boolean);
}

export function mapInvoice(e: Entry): Invoice {
  const f = fields(e);
  const delivery = pick(f, "Delivery Address");
  const lines = Array.isArray(f["Lines"]) ? (f["Lines"] as Row[]) : [];
  return {
    no: str(e.documentId ?? f["Document No"] ?? f["Doc No"]),
    date: day(f["Document Date"] ?? e.date),
    shipVia: str(f["Ship Via"]),
    customerCode: str(f["Customer Code"]),
    customerName: str(f["Customer Name"]),
    phone: str(f["Delivery Phone"]) || str(f["Phone"]),
    attention: str(f["Delivery Contact"]) || str(f["Attention"]),
    email: str(f["Email Address"]),
    address: delivery.length ? delivery : pick(f, "Invoice Address"),
    terms: str(f["Terms"]),
    total: num(f["Total"]),
    totalEx: num(f["Total (ex SST)"]),
    tax: num(f["Tax"]),
    lines: lines.map((l, i) => ({
      id: str(l["id"]) || String(i),
      code: str(l["Item Code"]),
      d1: str(l["Description"]),
      d2: str(l["Further Description"]),
      qty: num(l["Qty"]),
      uom: str(l["UOM"]),
      price: num(l["Unit Price"]),
      sub: num(l["Subtotal"]),
    })),
  };
}

export function mapCreditNote(e: Entry): CreditNote {
  const f = fields(e);
  const reason = str(f["Reason"]) || str(f["Description"]);
  const lines = Array.isArray(f["Lines"]) ? (f["Lines"] as Row[]) : [];
  return {
    no: str(e.documentId),
    customerCode: str(f["Customer Code"]),
    date: day(e.date ?? f["Document Date"]),
    reason,
    unapplied: num(f["Unapplied"]),
    kind: /discount|折扣|rebate|price/i.test(reason) ? "discount" : "return",
    // Credit Note Balances carry account lines (description + amount), not item quantities.
    lines: lines.map((l) => ({ code: "", d1: str(l["Description"]), qty: 0, uom: "", sub: num(l["Amount"]) })),
  };
}

/** Posted invoices for one Ship Via on the given days. */
export async function fetchInvoices(shipVia: string, days: string[]): Promise<Invoice[]> {
  const sorted = [...days].sort();
  const entries = await list({
    moduleId: MODULE_INVOICES,
    filters: {
      items: [
        { field: "state", operator: "is", payload: "Posted" },
        { field: "Ship Via", operator: "is", payload: shipVia },
        {
          field: "Document Date",
          operator: "between",
          payload: { startDate: `${sorted[0]}T00:00:00+08:00`, endDate: `${sorted[sorted.length - 1]}T23:59:59+08:00` },
        },
      ],
    },
  });
  return entries
    .filter((e) => !e.state || e.state === "Posted")
    .map(mapInvoice)
    // Filter again here in case the API ignores a filter.
    .filter((i) => i.shipVia === shipVia && days.includes(i.date));
}

/** Unapplied credit notes of the given customers. */
export async function fetchCreditNotes(customerCodes: Set<string>): Promise<CreditNote[]> {
  if (customerCodes.size === 0) return [];
  const entries = await list({
    moduleId: MODULE_CN_BALANCES,
    filters: {
      items: [
        { field: "state", operator: "is", payload: "Issued" },
        { field: "Unapplied", operator: "above", payload: { above: 0 } },
      ],
    },
  });
  return entries
    .filter((e) => !e.state || e.state === "Issued")
    .map(mapCreditNote)
    .filter((c) => customerCodes.has(c.customerCode) && c.unapplied > 0);
}
