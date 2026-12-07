import "server-only";
import { Pool } from "pg";

/*
 * Shared Postgres pool (Neon). Created on first use so `next build`
 * does not need DATABASE_URL.
 */
let pool: Pool | null = null;

export function getPool() {
  if (!pool) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) throw new Error("DATABASE_URL is not set");
    pool = new Pool({ connectionString, max: 5 });
  }
  return pool;
}
