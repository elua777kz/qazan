// Подключение к PostgreSQL.
// - Если в .env задан DATABASE_URL — используется внешний PostgreSQL (Docker или установленный).
// - Если нет — встроенный PostgreSQL (PGlite), данные хранятся в backend/pgdata. Ничего ставить не нужно.
// При первом запуске таблицы и тестовые данные создаются автоматически.
import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as schema from './schema.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const readSql = (name) => fs.readFileSync(path.join(root, 'sql', name), 'utf8');
const url = process.env.DATABASE_URL?.trim();

export let db;
export let dbMode;
let execRaw; // выполнить SQL-файл (несколько команд)
let close;

if (url) {
  const pg = (await import('pg')).default;
  const { drizzle } = await import('drizzle-orm/node-postgres');
  pg.types.setTypeParser(1082, (v) => v); // DATE -> 'YYYY-MM-DD'
  const pool = new pg.Pool({ connectionString: url });
  db = drizzle(pool, { schema });
  execRaw = (sql) => pool.query(sql);
  close = () => pool.end();
  dbMode = 'postgres';
} else {
  const { PGlite, types } = await import('@electric-sql/pglite');
  const { drizzle } = await import('drizzle-orm/pglite');
  const dataDir = process.env.PGLITE_DIR === 'memory' ? undefined : path.join(root, 'pgdata');
  const client = new PGlite(dataDir, { parsers: { [types.DATE]: (v) => v } });
  db = drizzle(client, { schema });
  execRaw = (sql) => client.exec(sql);
  close = () => client.close();
  dbMode = 'pglite';
}

export const runSql = (...files) => files.reduce((p, f) => p.then(() => execRaw(readSql(f))), Promise.resolve());
export const resetDb = () => runSql('schema.sql', 'seed.sql');
export const closeDb = () => close();

// Автосоздание таблиц при первом запуске
const [{ exists }] = await execRaw("SELECT to_regclass('public.users') IS NOT NULL AS exists")
  .then((r) => (Array.isArray(r) ? r.at(-1).rows : r.rows));
if (!exists) {
  await resetDb();
  console.log('База создана и заполнена тестовыми данными');
}
