// Checks the Inistate connection: npm run inistate:check [-- "D 久军"]
// Same calls as src/lib/inistate.ts. Prints counts and invoice numbers, never the API key.
const key = process.env.INISTATE_API_KEY;
if (!key) {
  console.error("INISTATE_API_KEY is not set in .env.local");
  process.exit(1);
}
const BASE = process.env.INISTATE_API_URL || "https://api.inistate.com";
const WS = process.env.INISTATE_WORKSPACE_ID || "13385";
const shipVia = process.argv[2] || "D 久军";
const day = (off) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Singapore" }).format(new Date(Date.now() + off * 86400000));
const [d0, d1] = [day(0), day(1)];

async function post(path, body) {
  const res = await fetch(`${BASE}${path}`, {
    method: "POST",
    headers: { Authorization: `fsk ${key}`, wsId: WS, "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status} on ${path}: ${text.slice(0, 200)}`);
  const json = JSON.parse(text);
  return json.data ?? json;
}
const view = async (moduleId, entryId) =>
  (await post("/api/activity/form", { moduleId, activityId: "view", entryId })).classificationForm?.default ?? {};

const t0 = Date.now();
const inv = await post("/api/workspace/list", {
  moduleId: "64686",
  listingId: "iv-open",
  currentPage: 0,
  pageSize: 200,
  filters: {
    items: [
      { field: "Ship Via", operator: "is", payload: shipVia },
      { field: "Document Date", operator: "between", payload: { startDate: `${d0}T00:00:00+08:00`, endDate: `${d1}T23:59:59+08:00` } },
    ],
  },
});
console.log(`Posted invoices for ${shipVia}, ${d0}..${d1}: ${inv.list.length}`);
// One at a time: Inistate fails on parallel requests with the same key.
const full = [];
for (const s of inv.list) full.push({ s, f: await view("64686", s.id) });
const codes = new Set();
for (const { s, f } of full) {
  codes.add(f.debtor);
  console.log(`  ${s.documentId}  ${String(f.docDate).slice(0, 10)}  ${f.shipVia}  ${f.debtor}  lines:${(f.lines || []).length}  total:${f.total}`);
}
const cn = await post("/api/workspace/list", {
  moduleId: "64701",
  listingId: "nb-unapplied",
  currentPage: 0,
  pageSize: 200,
  filters: { items: [{ type: "or", items: [...codes].map((c) => ({ field: "Customer Code", operator: "is", payload: c })) }] },
});
console.log(`Unapplied credit notes for those ${codes.size} customers: ${cn.list.length}`);
for (const s of cn.list) console.log(`  ${s.documentId}  ${s.extension?.partyCode}  unapplied:${s.extension?.unapplied}`);
console.log(`Took ${((Date.now() - t0) / 1000).toFixed(1)} s`);
