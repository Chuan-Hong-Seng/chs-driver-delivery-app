import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getPool } from "@/lib/db";

// Session = random token in an httpOnly cookie; the database keeps only its SHA-256 hash.
const COOKIE = "chs_session";
const DAYS = 30;

export type User = {
  username: string;
  role: "driver" | "admin";
  shipVia: string | null;
  code: string | null;
  phone: string | null;
  mustChange: boolean;
};

const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");

export async function createSession(username: string) {
  const token = randomBytes(32).toString("base64url");
  const expires = new Date(Date.now() + DAYS * 86400_000);
  const db = getPool();
  await db.query("delete from sessions where expires_at < now()");
  await db.query("insert into sessions (token_hash, username, expires_at) values ($1, $2, $3)", [
    hashToken(token),
    username,
    expires,
  ]);
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires,
  });
}

export async function destroySession() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await getPool().query("delete from sessions where token_hash = $1", [hashToken(token)]);
  jar.delete(COOKIE);
}

/** The logged-in user, or null. Reads the request cookie, so callers must sit behind <Suspense>. */
export async function getCurrentUser(): Promise<User | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const { rows } = await getPool().query(
    `select u.username, u.role, u.ship_via, u.code, u.phone, u.must_change
       from sessions s join app_users u on u.username = s.username
      where s.token_hash = $1 and s.expires_at > now() and u.active`,
    [hashToken(token)],
  );
  const r = rows[0];
  if (!r) return null;
  return { username: r.username, role: r.role, shipVia: r.ship_via, code: r.code, phone: r.phone, mustChange: r.must_change };
}

/** For pages: send to /login (or /password) unless the user is allowed here. */
export async function requireUser(role?: User["role"], opts: { allowMustChange?: boolean } = {}): Promise<User> {
  const u = await getCurrentUser();
  if (!u) redirect("/login");
  if (u.mustChange && !opts.allowMustChange) redirect("/password");
  if (role && u.role !== role) redirect("/");
  return u;
}

export const homeFor = (u: User) => (u.role === "admin" ? "/admin" : "/stops");
