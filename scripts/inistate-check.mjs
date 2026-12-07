// Checks the Inistate connection: npm run inistate:check [-- "D 久军"]
// Prints the response shape (field names, counts), never the API key.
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

async function list(body) {
  const res = await fetch(`${BASE}/api/workspace/list`, {
    method: "POST",
    headers: { Authorization: `fsk ${key}`, wsId: WS, "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* not JSON */ }
  return { status: res.status, json, text: text.slice(0, 300) };
}

function describe(label, r) {
  console.log(`\n== ${label}: HTTP ${r.status}`);
  if (!r.json) return console.log("Body (not JSON):", r.text);
  const { list = [], ...rest } = r.json;
  console.log("Top-level:", Object.keys(r.json).join(", "), "| count:", rest.count, "| totalPages:", rest.totalPages);
  console.log("Items on this page:", list.length);
  const e = list[0];
  if (!e) return;
  console.log("Item keys:", Object.keys(e).join(", "));
  if (e.data) console.log("data keys:", Object.keys(e.data).join(", "));
  const f = { ...e, ...(e.data || {}) };
  const lines = f["Lines"];
  console.log("documentId:", e.documentId, "| state:", e.state, "| date:", e.date ?? f["Document Date"]);
  console.log("Ship Via:", f["Ship Via"], "| Customer Code:", f["Customer Code"], "| Total:", f["Total"]);
  console.log("Lines:", Array.isArray(lines) ? `${lines.length} rows, keys: ${Object.keys(lines[0] || {}).join(", ")}` : typeof lines);
}

describe(
  `Invoices for ${shipVia}, ${d0}..${d1}`,
  await list({
    moduleId: "64686",
    currentPage: 0,
    pageSize: 5,
    filters: {
      items: [
        { field: "state", operator: "is", payload: "Posted" },
        { field: "Ship Via", operator: "is", payload: shipVia },
        { field: "Document Date", operator: "between", payload: { startDate: `${d0}T00:00:00+08:00`, endDate: `${d1}T23:59:59+08:00` } },
      ],
    },
  }),
);
describe(
  "Unapplied credit notes",
  await list({
    moduleId: "64701",
    currentPage: 0,
    pageSize: 3,
    filters: {
      items: [
        { field: "state", operator: "is", payload: "Issued" },
        { field: "Unapplied", operator: "above", payload: { above: 0 } },
      ],
    },
  }),
);
