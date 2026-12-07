import { getCurrentUser } from "@/lib/auth";
import { getDriverData } from "@/lib/invoices";

// The first refresh of the day downloads each invoice from Inistate (~5 s each), so allow time.
export const maxDuration = 300;

// The driver's invoices for today and tomorrow. Called when the driver taps Refresh;
// the phone keeps the answer so the list still opens without signal.
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "invalid_session" }, { status: 401 });
  if (user.mustChange) return Response.json({ error: "must_change_password" }, { status: 403 });
  if (user.role !== "driver") return Response.json({ error: "not_driver" }, { status: 403 });
  try {
    return Response.json(await getDriverData(user), { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    // Inistate unreachable or the key is wrong: the phone keeps showing its last copy.
    console.error("getDriverData failed:", err instanceof Error ? err.message : err);
    return Response.json({ error: "source_unavailable" }, { status: 502 });
  }
}
