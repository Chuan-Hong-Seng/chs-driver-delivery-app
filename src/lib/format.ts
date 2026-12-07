import type { Invoice } from "@/lib/types";

export const r2 = (n: number) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
export const fmt = (n: number) =>
  r2(n).toLocaleString("en-SG", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const money = (n: number) => "$" + fmt(n);
export const fmtQty = (n: number) => String(r2(n));
export const fmtDT = (iso: string | null | undefined, lang: "zh" | "en") =>
  iso
    ? new Date(iso).toLocaleString(lang === "zh" ? "zh-SG" : "en-SG", {
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "";

// ----- addresses & phones -----
export const addrLines = (i: Invoice) =>
  (i.address || []).map((s) => (s || "").trim()).filter((s) => s && s !== i.customerName);
export const addr = (i: Invoice) => addrLines(i).join(", ");
export const addrForMap = (i: Invoice) =>
  addrLines(i)
    .filter((s) => !/送货|time|pm|am/i.test(s))
    .join(" ") + (/singapore/i.test(addr(i)) ? "" : " Singapore");
export const mapUrl = (i: Invoice) =>
  "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(addrForMap(i));
export const telNo = (p: string) => (p || "").replace(/[^\d+]/g, "");
