import "server-only";
import type { User } from "@/lib/auth";
import { sgDay } from "@/lib/dates";
import { fetchAllDriverInvoices, fetchCreditNotes, fetchInvoices, findCachedInvoice, inistateEnabled } from "@/lib/inistate";
import { sampleCreditNotes, sampleInvoices } from "@/lib/sample-data";
import type { CreditNote, Invoice } from "@/lib/types";

// Invoices come live from Inistate when INISTATE_API_KEY is set, otherwise from the sample data.
// Read-only: nothing is ever written back to Inistate / AutoCount.

const byNo = (a: Invoice, b: Invoice) => a.date.localeCompare(b.date) || a.no.localeCompare(b.no);

/** One driver's invoices on the given days. */
export async function invoicesFor(shipVia: string, days: string[]): Promise<Invoice[]> {
  const list = inistateEnabled()
    ? await fetchInvoices(shipVia, days)
    : sampleInvoices().filter((i) => i.shipVia === shipVia && days.includes(i.date));
  return list.sort(byNo);
}

/** All drivers' invoices on one day. */
export async function invoicesForDay(date: string): Promise<Invoice[]> {
  const list = inistateEnabled()
    ? await fetchAllDriverInvoices([date])
    : sampleInvoices().filter((i) => i.date === date && i.shipVia.startsWith("D "));
  return list.sort(byNo);
}

/** An invoice by number, without calling Inistate (it must have been loaded for a driver before). */
export async function findInvoice(no: string): Promise<Invoice | null> {
  if (inistateEnabled()) return findCachedInvoice(no);
  return sampleInvoices().find((i) => i.no === no) ?? null;
}

export async function creditNotesFor(invoices: Invoice[]): Promise<CreditNote[]> {
  const codes = new Set(invoices.map((i) => i.customerCode));
  if (inistateEnabled()) return fetchCreditNotes(codes);
  return sampleCreditNotes().filter((c) => codes.has(c.customerCode) && c.unapplied > 0);
}

export const driverDays = (): [string, string] => [sgDay(0), sgDay(1)];

export const meOf = (user: User) => ({
  username: user.username,
  role: user.role,
  shipVia: user.shipVia,
  code: user.code,
  phone: user.phone,
});
