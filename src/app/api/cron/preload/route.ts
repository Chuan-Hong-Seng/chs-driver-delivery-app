import { getPool } from "@/lib/db";
import { sgDay } from "@/lib/dates";
import { inistateEnabled, preloadInvoices } from "@/lib/inistate";

// Called by Vercel Cron (vercel.json) every 2 hours, 05:00-21:00 Singapore time.
// Downloads the drivers' invoices for today and tomorrow ahead of time, so a driver's
// Refresh reads them from Neon in a few seconds instead of waiting for Inistate.
export const maxDuration = 300;

const BUDGET_MS = 240_000;

export async function GET(request: Request) {
  // Vercel sends "Authorization: Bearer $CRON_SECRET" when CRON_SECRET is set.
  const secret = process.env.CRON_SECRET;
  if (secret && request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  if (!inistateEnabled()) return Response.json({ skipped: "no INISTATE_API_KEY" });

  const pool = getPool();
  const { rowCount } = await pool.query(
    `insert into job_locks (name, locked_until) values ('preload', now() + interval '290 seconds')
     on conflict (name) do update set locked_until = excluded.locked_until
     where job_locks.locked_until < now()`,
  );
  if (!rowCount) return Response.json({ skipped: "already running" });

  try {
    const result = await preloadInvoices([sgDay(0), sgDay(1)], BUDGET_MS);
    console.log("preload", result);
    return Response.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("preload failed:", err instanceof Error ? err.message : err);
    return Response.json({ error: "source_unavailable" }, { status: 502 });
  } finally {
    await pool.query("update job_locks set locked_until = now() where name = 'preload'");
  }
}
