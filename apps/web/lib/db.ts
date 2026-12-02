import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { getEnv } from './env.js';
import * as schema from './schema.js';

type AppDb = ReturnType<typeof drizzle<typeof schema>>;

let cachedDb: AppDb | null = null;
let cachedSqlite: Database.Database | null = null;

function ensureSchema(sqlite: Database.Database): void {
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY NOT NULL,
      name TEXT NOT NULL,
      path TEXT NOT NULL,
      git_url TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS runs (
      id TEXT PRIMARY KEY NOT NULL,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      status TEXT NOT NULL,
      branch TEXT,
      baseline_json TEXT,
      final_json TEXT,
      health_score INTEGER NOT NULL DEFAULT 100,
      health_breakdown_json TEXT,
      tool_summaries_json TEXT,
      report_markdown TEXT,
      logs_json TEXT,
      error TEXT,
      started_at TEXT NOT NULL,
      finished_at TEXT
    );

    CREATE TABLE IF NOT EXISTS findings (
      id TEXT PRIMARY KEY NOT NULL,
      run_id TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
      tool TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'lint',
      file TEXT NOT NULL,
      line INTEGER,
      rule TEXT NOT NULL,
      message TEXT NOT NULL,
      severity TEXT NOT NULL,
      bucket TEXT NOT NULL,
      auto_fixable INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'pending',
      diff TEXT,
      reason TEXT,
      dynamic_usage_detected INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS settings (
      id TEXT PRIMARY KEY NOT NULL,
      project_id TEXT REFERENCES projects(id) ON DELETE CASCADE,
      config_json TEXT NOT NULL
    );
  `);
}

export function getDb(): AppDb {
  if (cachedDb) return cachedDb;
  const dbUrl = getEnv().DATABASE_URL;
  const dbPath = dbUrl.startsWith('file:') ? dbUrl.slice(5) : dbUrl;
  const absPath = dbPath === ':memory:' ? ':memory:' : path.resolve(dbPath);

  if (absPath !== ':memory:') {
    fs.mkdirSync(path.dirname(absPath), { recursive: true });
  }

  const sqlite = new Database(absPath);
  sqlite.pragma('journal_mode = WAL');
  sqlite.pragma('foreign_keys = ON');
  ensureSchema(sqlite);

  cachedSqlite = sqlite;
  cachedDb = drizzle(sqlite, { schema });
  return cachedDb;
}

export function checkDbHealth(): boolean {
  try {
    getDb();
    cachedSqlite?.prepare('SELECT 1').get();
    return true;
  } catch {
    return false;
  }
}

export function resetDbForTests(): void {
  cachedSqlite?.close();
  cachedSqlite = null;
  cachedDb = null;
}
