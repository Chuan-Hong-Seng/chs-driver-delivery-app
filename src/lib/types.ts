// Shapes shared by server and browser.

export type InvoiceLine = {
  id: string;
  code: string;
  d1: string; // Description 1
  d2: string; // Further Description
  qty: number;
  uom: string;
  price: number;
  sub: number;
};

export type Invoice = {
  no: string;
  date: string; // YYYY-MM-DD
  shipVia: string;
  customerCode: string;
  customerName: string;
  phone: string;
  attention: string;
  email: string;
  address: string[];
  terms: string;
  total: number;
  totalEx: number;
  tax: number;
  lines: InvoiceLine[];
};

export type CreditNote = {
  no: string;
  customerCode: string;
  date: string;
  reason: string;
  unapplied: number;
  kind: "return" | "discount";
  lines: { code: string; d1: string; qty: number; uom: string; sub: number }[];
};

export type Me = {
  username: string;
  role: "driver" | "admin";
  shipVia: string | null;
  code: string | null;
  phone: string | null;
};

/** What GET /api/driver/invoices returns; the phone keeps the last copy for offline use. */
export type DriverData = {
  me: Me;
  dates: [string, string]; // today, tomorrow (Singapore)
  invoices: Invoice[];
  creditNotes: CreditNote[];
  fetchedAt: string;
};
