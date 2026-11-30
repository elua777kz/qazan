// Выполняет SQL-файлы через DATABASE_URL (psql не нужен).
// node scripts/run-sql.js sql/schema.sql sql/seed.sql
import 'dotenv/config';
import fs from 'node:fs';
import pg from 'pg';

const files = process.argv.slice(2);
const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
try {
  await client.connect();
  for (const f of files) {
    await client.query(fs.readFileSync(f, 'utf8'));
    console.log(`✓ ${f}`);
  }
} catch (e) {
  console.error(`Ошибка: ${e.message}`);
  if (e.code === 'ECONNREFUSED') console.error('PostgreSQL не запущен. Запустите: docker compose up -d');
  process.exitCode = 1;
} finally {
  await client.end();
}
