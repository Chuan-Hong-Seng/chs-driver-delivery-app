import { isDate, safeDecode } from "@/lib/admin-data";
import { getCurrentUser } from "@/lib/auth";
import { reportPdf } from "@/lib/report-pdf";
import { getDayReport, getDriver } from "@/lib/work";

export const maxDuration = 300;

/** The daily collection report as a PDF: for admin, or for the driver it belongs to. */
export async function GET(_req: Request, ctx: { params: Promise<{ driver: string; date: string }> }) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });
  const p = await ctx.params;
  const name = safeDecode(p.driver);
  if (!isDate(p.date)) return Response.json({ error: "bad_request" }, { status: 400 });
  if (user.role !== "admin" && user.username !== name) return Response.json({ error: "noAccess" }, { status: 403 });
  const driver = await getDriver(name);
  if (!driver) return Response.json({ error: "notFound" }, { status: 404 });

  const report = await getDayReport(driver, p.date);
  const pdf = await reportPdf(report);
  const file = `CHS-${driver.code || "driver"}-${p.date}.pdf`;
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${file}"; filename*=UTF-8''${encodeURIComponent(`CHS-${driver.username}-${p.date}.pdf`)}`,
      "Cache-Control": "private, no-store",
    },
  });
}
