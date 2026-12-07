"use server";

import { randomInt } from "node:crypto";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { createSession, destroySession, getCurrentUser, homeFor } from "@/lib/auth";
import { getPool } from "@/lib/db";
import { hashPassword, MIN_PASSWORD_LENGTH, verifyPassword } from "@/lib/password";

// Error codes are i18n keys; the form shows them in the driver's language.
export type FormState = { error?: string; ok?: string; tempPassword?: string } | null;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function login(_prev: FormState, form: FormData): Promise<FormState> {
  const username = String(form.get("username") ?? "");
  const password = String(form.get("password") ?? "");
  const { rows } = await getPool().query(
    "select username, role, pw_hash, must_change from app_users where username = $1 and active",
    [username],
  );
  const u = rows[0];
  if (!u || !(await verifyPassword(password, u.pw_hash))) {
    await sleep(1000); // slows down password guessing
    return { error: "badLogin" };
  }
  await createSession(u.username);
  redirect(u.must_change ? "/password" : u.role === "admin" ? "/admin" : "/stops");
}

export async function logout() {
  await destroySession();
  redirect("/login");
}

export async function changePassword(_prev: FormState, form: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const pw = String(form.get("password") ?? "");
  const again = String(form.get("confirm") ?? "");
  if (pw.length < MIN_PASSWORD_LENGTH) return { error: "pwTooShort" };
  if (pw !== again) return { error: "pwMismatch" };
  await getPool().query("update app_users set pw_hash = $1, must_change = false where username = $2", [
    await hashPassword(pw),
    user.username,
  ]);
  redirect(homeFor(user));
}

/** Admin: give a user a new 6-digit temporary password and sign them out everywhere. */
export async function resetPassword(_prev: FormState, form: FormData): Promise<FormState> {
  const admin = await getCurrentUser();
  if (!admin || admin.role !== "admin") return { error: "noAccess" };
  const target = String(form.get("username") ?? "");
  if (!target || target === admin.username) return { error: "noAccess" };
  const temp = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const db = getPool();
  const r = await db.query("update app_users set pw_hash = $1, must_change = true where username = $2", [
    await hashPassword(temp),
    target,
  ]);
  if (!r.rowCount) return { error: "notFoundUser" };
  await db.query("delete from sessions where username = $1", [target]);
  // Same event shape the phones send: the whole event object lives in `data`.
  const id = `${Date.now()}-${randomInt(1e9).toString(36)}`;
  const ts = new Date().toISOString();
  await db.query("insert into events (id, username, ts, type, data) values ($1, $2, $3, 'passwordReset', $4)", [
    id,
    admin.username,
    ts,
    JSON.stringify({ id, user: admin.username, role: "admin", type: "passwordReset", ts, target, pos: null, gps: "server" }),
  ]);
  refresh(); // re-render the admin list (status now "temporary password")
  return { ok: target, tempPassword: temp };
}
