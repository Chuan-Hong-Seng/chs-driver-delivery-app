import "server-only";
import type { User } from "@/lib/auth";
import { sgDay } from "@/lib/dates";
import { fetchCreditNotes, fetchInvoices, inistateEnabled } from "@/lib/inistate";
import { sampleCreditNotes, sampleInvoices } from "@/lib/sample-data";
import type { CreditNote, DriverData, Invoice } from "@/lib/types";

// Invoices come live from Inistate when INISTATE_API_KEY is set, otherwise from the sample data.
// Read-only: nothing is ever written back to Inistate / AutoCount.
export async function getDriverData(user: User): Promise<DriverData> {
  const dates: [string, string] = [sgDay(0), sgDay(1)];
  const shipVia = user.shipVia ?? "";
  let invoices: Invoice[];
  let creditNotes: CreditNote[];

  if (inistateEnabled()) {
    invoices = await fetchInvoices(shipVia, dates);
    creditNotes = await fetchCreditNotes(new Set(invoices.map((i) => i.customerCode)));
  } else {
    invoices = sampleInvoices().filter((i) => i.shipVia === shipVia && dates.includes(i.date));
    const codes = new Set(invoices.map((i) => i.customerCode));
    creditNotes = sampleCreditNotes().filter((c) => codes.has(c.customerCode) && c.unapplied > 0);
  }

  invoices.sort((a, b) => a.date.localeCompare(b.date) || a.no.localeCompare(b.no));
  return {
    me: { username: user.username, role: user.role, shipVia: user.shipVia, code: user.code, phone: user.phone },
    dates,
    invoices,
    creditNotes,
    fetchedAt: new Date().toISOString(),
  };
}
