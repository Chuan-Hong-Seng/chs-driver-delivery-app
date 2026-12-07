// Creates the admin login and one login per driver (AutoCount Shipping Method list).
// Existing users are left alone. New users get a random 6-digit temporary password,
// written to temp-passwords-<date>.txt (git-ignored), not printed to the screen.
// Run: node --env-file=.env.local scripts/seed-users.mjs
import { randomInt } from "node:crypto";
import { writeFile } from "node:fs/promises";
import pg from "pg";
import { hashPassword } from "./lib/password.mjs";

// Keep in step with src/lib/drivers.ts
const USERS = [
  { username: "admin", role: "admin" },
  { username: "久军", shipVia: "D 久军", code: "D003", phone: "9859 4760" },
  { username: "士跃", shipVia: "D 士跃", code: "D010", phone: "9035 9377" },
  { username: "David", shipVia: "D David", code: "D014", phone: "8207 6787" },
  { username: "Hock", shipVia: "D Hock", code: "D016", phone: "8766 4017" },
  { username: "金辉", shipVia: "D 金辉", code: "D018", phone: "9175 8047" },
  { username: "阿海", shipVia: "D 阿海", code: "D028", phone: "9374 9277" },
  { username: "曉中", shipVia: "D 曉中", code: "D032", phone: "8192 2177" },
  { username: "阿华", shipVia: "D 阿华", code: "D037", phone: "9298 4382" },
  { username: "Peng", shipVia: "D Peng", code: "D039", phone: "9834 8511" },
  { username: "Ong", shipVia: "D Ong", code: "D046", phone: "9101 7665" },
  { username: "Hoe", shipVia: "D Hoe", code: "D048", phone: "8912 0089" },
  { username: "Jackson", shipVia: "D Jackson", code: "D049", phone: "8389 6170" },
  { username: "Lam", shipVia: "D Lam", code: "D050", phone: "016-9515681" },
  { username: "Tze Hua", shipVia: "D Tze Hua", code: "D051", phone: "9616 1635" },
];

const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL_UNPOOLED is not set (run with --env-file=.env.local)");

const client = new pg.Client({ connectionString: url });
await client.connect();
const created = [];
try {
  for (const u of USERS) {
    const pw = String(randomInt(0, 1_000_000)).padStart(6, "0");
    const r = await client.query(
      `insert into app_users (username, role, ship_via, code, phone, pw_hash, must_change)
       values ($1, $2, $3, $4, $5, $6, true) on conflict (username) do nothing`,
      [u.username, u.role || "driver", u.shipVia || null, u.code || null, u.phone || null, hashPassword(pw)],
    );
    if (r.rowCount) created.push({ ...u, pw });
  }
} finally {
  await client.end();
}

if (!created.length) {
  console.log("No new users: everyone already has a login.");
} else {
  const file = `temp-passwords-${new Date().toISOString().slice(0, 10)}-${Date.now()}.txt`;
  const lines = [
    "CHS Driver: temporary passwords (each person must change it at first login).",
    "Give each driver only their own line, then delete this file.",
    "",
    ...created.map((u) => `${(u.code || "").padEnd(5)} ${u.username.padEnd(10)} ${u.pw}`),
    "",
  ];
  await writeFile(file, lines.join("\n"), { flag: "wx" });
  console.log(`Created ${created.length} logins. Temporary passwords saved to ${file} (git-ignored).`);
}
