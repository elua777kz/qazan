// Выполняет SQL-файлы из папки sql/: node scripts/run-sql.js schema.sql seed.sql
import { runSql, closeDb, dbMode } from '../src/db.js';

const files = process.argv.slice(2).map((f) => f.replace(/^sql[\\/]/, ''));
try {
  await runSql(...files);
  files.forEach((f) => console.log(`✓ sql/${f}`));
  console.log(`База: ${dbMode === 'pglite' ? 'встроенный PostgreSQL (backend/pgdata)' : 'PostgreSQL из DATABASE_URL'}`);
} catch (e) {
  console.error(`Ошибка: ${e.message}`);
  process.exitCode = 1;
} finally {
  await closeDb();
}
