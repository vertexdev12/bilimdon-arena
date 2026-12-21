import { migrate as migratePg } from 'drizzle-orm/postgres-js/migrator';
import { migrate as migratePglite } from 'drizzle-orm/pglite/migrator';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { existsSync } from 'node:fs';
import { db } from './client';
import { env } from '../config/env';

export async function runMigrations() {
  const here = dirname(fileURLToPath(import.meta.url));
  // dev: src/db -> ../../drizzle ; prod (dist): dist -> ../drizzle
  const folder = [resolve(here, '../../drizzle'), resolve(here, '../drizzle'), resolve(process.cwd(), 'drizzle')].find(existsSync);
  if (!folder) throw new Error('drizzle migratsiya papkasi topilmadi');
  if (env.DATABASE_URL.startsWith('pglite://')) await migratePglite(db as never, { migrationsFolder: folder });
  else await migratePg(db as never, { migrationsFolder: folder });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  runMigrations().then(() => { console.log('✅ Migratsiyalar bajarildi'); process.exit(0); })
    .catch((e) => { console.error(e); process.exit(1); });
}
