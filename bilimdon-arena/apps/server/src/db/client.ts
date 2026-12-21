import { drizzle as drizzlePg } from 'drizzle-orm/postgres-js';
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite';
import postgres from 'postgres';
import { PGlite } from '@electric-sql/pglite';
import * as schema from './schema';
import { env } from '../config/env';

/**
 * DATABASE_URL:
 *   postgres://...      — production (Supabase / Neon / Railway / o'z serveringiz)
 *   pglite://./.pglite  — lokal, Docker'siz (WASM Postgres, fayl tizimida)
 *   pglite://memory     — testlar uchun
 */
function create(url: string) {
  if (url.startsWith('pglite://')) {
    const path = url.slice('pglite://'.length);
    const client = path === 'memory' ? new PGlite() : new PGlite(path);
    return drizzlePglite(client, { schema });
  }
  const client = postgres(url, { max: 10 });
  return drizzlePg(client, { schema });
}

export type DB = ReturnType<typeof drizzlePg<typeof schema>>;
// Ikkala drayver ham bir xil query-builder API beradi; tipni yagona ko'rinishga keltiramiz.
export const db = create(env.DATABASE_URL) as unknown as DB;
export { schema };
