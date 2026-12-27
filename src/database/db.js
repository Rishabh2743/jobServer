import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export function openDb(path) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });

  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 5000;

    CREATE TABLE IF NOT EXISTS jobs (
      id         TEXT PRIMARY KEY,
      client_id  TEXT NOT NULL,
      payload    TEXT NOT NULL,
      status     TEXT NOT NULL DEFAULT 'queued'
                 CHECK (status IN ('queued','running','done','failed')),
      attempts   INTEGER NOT NULL DEFAULT 0,
      run_at     INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_jobs_client_created ON jobs (client_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_jobs_client_status ON jobs (client_id, status);
    CREATE INDEX IF NOT EXISTS idx_jobs_due ON jobs (status, run_at);
  `);
  return db;
}