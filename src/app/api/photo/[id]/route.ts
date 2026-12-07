import { getCurrentUser } from "@/lib/auth";
import { getPool } from "@/lib/db";

// A delivery photo (return, payment screenshot, receipt, signature): admin, or the driver who took it.
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return new Response("Unauthorized", { status: 401 });
  const { id } = await ctx.params;
  const { rows } = await getPool().query("select username, data from photos where id = $1", [id.replace(/^ph:/, "")]);
  const p = rows[0];
  if (!p || (user.role !== "admin" && p.username !== user.username)) return new Response("Not found", { status: 404 });
  const m = /^data:(image\/[a-z+]+);base64,([\s\S]*)$/.exec(p.data);
  if (!m) return new Response("Not found", { status: 404 });
  return new Response(Buffer.from(m[2], "base64"), {
    headers: { "Content-Type": m[1], "Cache-Control": "private, max-age=31536000, immutable" },
  });
}
