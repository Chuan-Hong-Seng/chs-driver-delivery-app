import "server-only";
import type { User } from "@/lib/auth";
import { sgDay } from "@/lib/dates";
import { sampleCreditNotes, sampleInvoices } from "@/lib/sample-data";
import type { DriverData } from "@/lib/types";

// Invoices come from sample data for now. When the Inistate API key arrives, only this
// file changes: fetch the driver's invoices (Ship Via = user.shipVia) for today and tomorrow,
// and the unapplied credit notes of those customers.
export async function getDriverData(user: User): Promise<DriverData> {
  const dates: [string, string] = [sgDay(0), sgDay(1)];
  const invoices = sampleInvoices().filter((i) => i.shipVia === user.shipVia && dates.includes(i.date));
  const codes = new Set(invoices.map((i) => i.customerCode));
  const creditNotes = sampleCreditNotes().filter((c) => codes.has(c.customerCode) && c.unapplied > 0);
  return {
    me: { username: user.username, role: user.role, shipVia: user.shipVia, code: user.code, phone: user.phone },
    dates,
    invoices,
    creditNotes,
    fetchedAt: new Date().toISOString(),
  };
}
