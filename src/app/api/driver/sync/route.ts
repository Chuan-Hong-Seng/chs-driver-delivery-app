import { getCurrentUser } from "@/lib/auth";
import { applyOps, getDriver, type SyncOp } from "@/lib/work";

// The phone's outbox: deliveries, closing, photos and activity recorded offline arrive here.
export const maxDuration = 60;

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "invalid_session" }, { status: 401 });
  if (user.mustChange) return Response.json({ error: "must_change_password" }, { status: 403 });
  if (user.role !== "driver") return Response.json({ error: "not_driver" }, { status: 403 });
  const driver = await getDriver(user.username);
  if (!driver) return Response.json({ error: "not_driver" }, { status: 403 });

  let ops: SyncOp[];
  try {
    const body = (await request.json()) as { ops?: SyncOp[] };
    ops = Array.isArray(body.ops) ? body.ops.slice(0, 50) : [];
  } catch {
    return Response.json({ error: "bad_request" }, { status: 400 });
  }
  const results = await applyOps(driver, ops);
  return Response.json({ results }, { headers: { "Cache-Control": "no-store" } });
}
