// Password hashing shared by scripts. Must stay identical to src/lib/password.ts.
// Format: scrypt$<saltBase64url>$<hashBase64url>
import { randomBytes, scryptSync } from "node:crypto";

export function hashPassword(pw) {
  const salt = randomBytes(16);
  const hash = scryptSync(pw, salt, 32);
  return `scrypt$${salt.toString("base64url")}$${hash.toString("base64url")}`;
}
