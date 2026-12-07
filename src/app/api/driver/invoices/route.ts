import { getCurrentUser } from "@/lib/auth";
import { creditNotesFor, driverDays, invoicesFor, meOf } from "@/lib/invoices";
import type { DriverData, ServerEod } from "@/lib/types";
import { eodsFor, getSettings, stopsFor } from "@/lib/work";

// The first refresh of the day may download invoices from Inistate (~5 s each), so allow time.
export const maxDuration = 300;

// The driver's invoices for today and tomorrow, plus what they already recorded (so a new phone,
// or an admin amendment, shows up). The phone keeps the answer so screens open without signal.
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "invalid_session" }, { status: 401 });
  if (user.mustChange) return Response.json({ error: "must_change_password" }, { status: 403 });
  if (user.role !== "driver" || !user.shipVia) return Response.json({ error: "not_driver" }, { status: 403 });
  try {
    const dates = driverDays();
    const invoices = await invoicesFor(user.shipVia, dates);
    const [creditNotes, stops, eodRows, settings] = await Promise.all([
      creditNotesFor(invoices),
      stopsFor(user.username, dates),
      eodsFor(user.username, dates),
      getSettings(),
    ]);
    const eods: Record<string, ServerEod> = Object.fromEntries(
      Object.entries(eodRows).map(([d, e]) => [
        d,
        { locked: e.locked, input: e.data.input, float: e.data.float, submittedAt: e.data.submittedAt, report: e.data.report },
      ]),
    );
    const body: DriverData = {
      me: meOf(user),
      dates,
      invoices,
      creditNotes,
      fetchedAt: new Date().toISOString(),
      float: settings.float,
      stops,
      eods,
    };
    return Response.json(body, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    // Inistate unreachable or the key is wrong: the phone keeps showing its last copy.
    console.error("driver invoices failed:", err instanceof Error ? err.message : err);
    return Response.json({ error: "source_unavailable" }, { status: 502 });
  }
}
