import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __dirname = dirname(fileURLToPath(import.meta.url));

const db = new DatabaseSync(join(__dirname, 'ministry.db'), {
  enableForeignKeyConstraints: true,
});

db.exec('PRAGMA journal_mode = WAL');

// Idempotent schema init (all tables use IF NOT EXISTS)
const schema = readFileSync(join(__dirname, 'schema.sql'), 'utf8');
db.exec(schema);

export default db;
