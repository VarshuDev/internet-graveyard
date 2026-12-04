import { neon } from '@neondatabase/serverless';
import { drizzle } from 'drizzle-orm/neon-http';
import * as schema from './schema';

let _db: ReturnType<typeof drizzle<typeof schema>> | null = null;

export function hasDatabaseUrl(): boolean {
  return Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.trim().length > 0);
}

/**
 * Lazy-initialized Neon Postgres Drizzle client.
 * Safe at Next.js build time even when DATABASE_URL is absent in CI.
 */
export function getDb() {
  if (!hasDatabaseUrl()) {
    throw new Error('DATABASE_URL environment variable is not configured.');
  }

  if (!_db) {
    const sql = neon(process.env.DATABASE_URL!);
    _db = drizzle(sql, { schema });
  }

  return _db;
}
