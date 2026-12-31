import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

export interface Migration {
  version: number;
  name: string;
  sql: string;
}

/** Append new migrations; never edit an old one. user_version tracks the schema. */
export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: 'countdowns-and-settings',
    sql: `
      CREATE TABLE countdowns (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        local_date TEXT NOT NULL,
        local_time TEXT NOT NULL,
        time_zone TEXT NOT NULL,
        follow_system_zone INTEGER NOT NULL DEFAULT 0,
        target_ts INTEGER NOT NULL,
        is_primary INTEGER NOT NULL DEFAULT 0,
        notify_before_ms TEXT NOT NULL DEFAULT '[]',
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        reached_at INTEGER,
        archived_at INTEGER
      );
      CREATE UNIQUE INDEX countdowns_one_primary ON countdowns(is_primary) WHERE is_primary = 1;
      CREATE TABLE countdown_thresholds_fired (
        countdown_id TEXT NOT NULL REFERENCES countdowns(id) ON DELETE CASCADE,
        threshold_ms INTEGER NOT NULL,
        fired_at INTEGER NOT NULL,
        PRIMARY KEY (countdown_id, threshold_ms)
      );
      CREATE TABLE countdown_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        countdown_id TEXT NOT NULL REFERENCES countdowns(id) ON DELETE CASCADE,
        at INTEGER NOT NULL,
        kind TEXT NOT NULL,
        data TEXT NOT NULL DEFAULT '{}'
      );
      CREATE INDEX countdown_events_by_countdown ON countdown_events(countdown_id, at);
      CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    `,
  },
  {
    version: 2,
    name: 'tasks-checkpoints-consequences',
    sql: `
      CREATE TABLE tasks (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        parent_id TEXT REFERENCES tasks(id) ON DELETE SET NULL,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        due_date TEXT,
        due_time TEXT,
        due_time_zone TEXT,
        due_ts INTEGER,
        completed_at INTEGER,
        priority TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('low','normal','high','urgent')),
        effort_weight REAL NOT NULL DEFAULT 1 CHECK (effort_weight > 0),
        consequence_mode TEXT NOT NULL DEFAULT 'none' CHECK (consequence_mode IN ('none','visual','normal','strict')),
        grace_ms INTEGER NOT NULL DEFAULT 0 CHECK (grace_ms >= 0),
        consequence_resolved_at INTEGER,
        archived_at INTEGER,
        sort_order INTEGER NOT NULL DEFAULT 0,
        CHECK ((due_ts IS NULL AND due_date IS NULL AND due_time IS NULL AND due_time_zone IS NULL)
            OR (due_ts IS NOT NULL AND due_date IS NOT NULL AND due_time IS NOT NULL AND due_time_zone IS NOT NULL))
      );
      CREATE INDEX tasks_by_due ON tasks(due_ts);
      CREATE INDEX tasks_by_parent ON tasks(parent_id);
      CREATE TABLE task_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
        at INTEGER NOT NULL,
        kind TEXT NOT NULL,
        data TEXT NOT NULL DEFAULT '{}'
      );
      CREATE INDEX task_events_by_task ON task_events(task_id, at);
      CREATE TABLE checkpoints (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        valid INTEGER NOT NULL DEFAULT 1
      );
      CREATE INDEX checkpoints_valid ON checkpoints(valid, created_at);
      CREATE TABLE consequence_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
        at INTEGER NOT NULL,
        deadline_ts INTEGER NOT NULL,
        grace_ms INTEGER NOT NULL,
        mode TEXT NOT NULL CHECK (mode IN ('visual','normal','strict')),
        outcome TEXT NOT NULL CHECK (outcome IN ('death','suppressed')),
        suppressed_reason TEXT,
        respawn_checkpoint_id INTEGER REFERENCES checkpoints(id),
        missed_while_away INTEGER NOT NULL DEFAULT 0,
        acknowledged_at INTEGER,
        UNIQUE (task_id, deadline_ts)
      );
      CREATE INDEX consequence_pending ON consequence_events(acknowledged_at) WHERE acknowledged_at IS NULL;
    `,
  },
  {
    version: 3,
    name: 'task-deadline-history',
    sql: `
      -- The first deadline a task ever had, kept for good (rescheduling never changes it).
      ALTER TABLE tasks ADD COLUMN original_due_ts INTEGER;
      -- The deadline that was in force when the task was completed, so "completed late" is a recorded fact.
      ALTER TABLE tasks ADD COLUMN completed_due_ts INTEGER;
      UPDATE tasks SET original_due_ts = COALESCE(
        (SELECT json_extract(e.data, '$.previousDueTimestamp') FROM task_events e
          WHERE e.task_id = tasks.id AND e.kind = 'deadline-changed' AND json_extract(e.data, '$.previousDueTimestamp') IS NOT NULL
          ORDER BY e.at ASC, e.id ASC LIMIT 1),
        due_ts);
      UPDATE tasks SET completed_due_ts = due_ts WHERE completed_at IS NOT NULL AND due_ts IS NOT NULL;
      CREATE INDEX tasks_by_completed ON tasks(completed_at);
    `,
  },
  {
    version: 4,
    name: 'imported-assets',
    sql: `
      CREATE TABLE assets (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        category TEXT NOT NULL CHECK (category IN ('character','enemy','obstacle','environment')),
        mime TEXT NOT NULL,
        width INTEGER NOT NULL,
        height INTEGER NOT NULL,
        bytes INTEGER NOT NULL,
        scale REAL NOT NULL DEFAULT 1,
        offset_x INTEGER NOT NULL DEFAULT 0,
        offset_y INTEGER NOT NULL DEFAULT 0,
        sheet TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        data BLOB NOT NULL
      );
    `,
  },
  {
    version: 5,
    name: 'routines',
    sql: `
      CREATE TABLE routines (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', items TEXT NOT NULL, schedule TEXT NOT NULL,
        time TEXT, reminder INTEGER NOT NULL DEFAULT 0, environment TEXT NOT NULL, foe TEXT, start_date TEXT NOT NULL,
        paused INTEGER NOT NULL DEFAULT 0, synced_through TEXT NOT NULL, reminded TEXT
      );
      CREATE TABLE routine_runs (
        routine_id TEXT NOT NULL REFERENCES routines(id) ON DELETE CASCADE,
        date TEXT NOT NULL,
        items TEXT NOT NULL,
        PRIMARY KEY (routine_id, date)
      );
    `,
  },
];

export const LATEST_SCHEMA_VERSION = MIGRATIONS[MIGRATIONS.length - 1].version;

export function getUserVersion(db: DatabaseSync): number {
  return Number((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version);
}

export function migrate(db: DatabaseSync): void {
  const current = getUserVersion(db);
  if (current > LATEST_SCHEMA_VERSION) {
    throw new Error(`This data was saved by a newer version of Thronebound (schema ${current}). Update the app to open it.`);
  }
  for (const m of MIGRATIONS) {
    if (m.version <= current) continue;
    db.exec('BEGIN IMMEDIATE');
    try {
      db.exec(m.sql);
      db.exec(`PRAGMA user_version = ${m.version}`);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }
}

export type DatabaseFactory = (file: string) => DatabaseSync;
const defaultFactory: DatabaseFactory = (file) => new DatabaseSync(file);

/**
 * Open (and migrate) the database. If anything fails after the file was opened,
 * the handle is closed before the error is rethrown. A handle left open locks
 * the file on Windows, which made later renames and removals fail (EBUSY/EPERM).
 */
export function openDatabase(file: string, factory: DatabaseFactory = defaultFactory): DatabaseSync {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = factory(file);
  try {
    db.exec('PRAGMA journal_mode = WAL');
    db.exec('PRAGMA synchronous = FULL');
    db.exec('PRAGMA foreign_keys = ON');
    db.exec('PRAGMA busy_timeout = 3000');
    migrate(db);
    return db;
  } catch (err) {
    closeQuietly(db);
    throw err;
  }
}

/** Close a handle, ignoring "already closed". Used only on failure paths, so the original error is never hidden. */
function closeQuietly(db: DatabaseSync | null | undefined): void {
  try {
    db?.close();
  } catch {
    /* already closed */
  }
}

// ---------------------------------------------------------------- backups

export type BackupKind = 'auto' | 'manual' | 'pre-restore';

export interface BackupInfo {
  file: string;
  name: string;
  kind: BackupKind;
  createdAt: number;
  sizeBytes: number;
}

const BACKUP_RE = /^thronebound-(\d{8})-(\d{6})-(auto|manual|pre-restore)\.sqlite$/;

function stamp(ts: number): string {
  const d = new Date(ts);
  const p = (n: number, w = 2): string => String(n).padStart(w, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

/** Write a consistent snapshot using VACUUM INTO (safe while the database is in use). */
export function createBackup(db: DatabaseSync, dir: string, kind: BackupKind, now = Date.now()): string {
  fs.mkdirSync(dir, { recursive: true });
  let target = path.join(dir, `thronebound-${stamp(now)}-${kind}.sqlite`);
  for (let i = 1; fs.existsSync(target); i++) {
    // Two backups in the same second: nudge the stamp.
    target = path.join(dir, `thronebound-${stamp(now + i * 1000)}-${kind}.sqlite`);
  }
  db.exec(`VACUUM INTO '${target.replace(/'/g, "''")}'`);
  return target;
}

/** Write a complete, consistent copy of the database to `file` (replacing it if it exists). */
export function exportDatabase(db: DatabaseSync, file: string): void {
  fs.rmSync(file, { force: true });
  db.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`);
}

export function listBackups(dir: string): BackupInfo[] {
  if (!fs.existsSync(dir)) return [];
  const out: BackupInfo[] = [];
  for (const name of fs.readdirSync(dir)) {
    const m = BACKUP_RE.exec(name);
    if (!m) continue;
    const file = path.join(dir, name);
    const stat = fs.statSync(file);
    out.push({ file, name, kind: m[3] as BackupKind, createdAt: stat.mtimeMs, sizeBytes: stat.size });
  }
  return out.sort((a, b) => b.createdAt - a.createdAt);
}

export function pruneBackups(dir: string, keepAuto = 14): void {
  const autos = listBackups(dir).filter((b) => b.kind === 'auto');
  for (const old of autos.slice(keepAuto)) fs.rmSync(old.file, { force: true });
}

/** Take a daily automatic backup if none exists from the last 24 hours. */
export function autoBackupIfDue(db: DatabaseSync, dir: string, now = Date.now()): string | null {
  const latestAuto = listBackups(dir).find((b) => b.kind === 'auto');
  if (latestAuto && now - latestAuto.createdAt < 24 * 3600 * 1000) return null;
  const file = createBackup(db, dir, 'auto', now);
  pruneBackups(dir);
  return file;
}

/** Check that a file is a usable Thronebound database. Returns an error message or null. */
export function validateDatabaseFile(file: string): string | null {
  let db: DatabaseSync | null = null;
  try {
    db = new DatabaseSync(file, { readOnly: true });
    const check = db.prepare('PRAGMA integrity_check').get() as { integrity_check: string };
    if (check.integrity_check !== 'ok') return 'The file failed its integrity check.';
    const v = getUserVersion(db);
    if (v < 1) return 'This does not look like a Thronebound backup.';
    if (v > LATEST_SCHEMA_VERSION) return 'This backup was made by a newer version of Thronebound.';
    db.prepare('SELECT COUNT(*) FROM countdowns').get();
    if (v >= 2) db.prepare('SELECT COUNT(*) FROM tasks').get();
    return null;
  } catch (err) {
    return err instanceof Error ? err.message : 'The file could not be opened.';
  } finally {
    try {
      db?.close();
    } catch {
      /* ignore */
    }
  }
}

function removeDbFiles(file: string): void {
  for (const suffix of ['', '-wal', '-shm']) fs.rmSync(file + suffix, { force: true });
}

export const PENDING_RESTORE = 'pending-restore.sqlite';

/**
 * Restoring is done as a swap at the next start, before the database is opened,
 * so no live handle ever has its file replaced underneath it.
 */
export function stageRestore(backupFile: string, userDataDir: string): string | null {
  const problem = validateDatabaseFile(backupFile);
  if (problem) return problem;
  fs.copyFileSync(backupFile, path.join(userDataDir, PENDING_RESTORE));
  return null;
}

export function applyPendingRestore(dbFile: string, userDataDir: string, backupDir: string): 'applied' | 'rejected' | 'none' {
  const pending = path.join(userDataDir, PENDING_RESTORE);
  if (!fs.existsSync(pending)) return 'none';
  if (validateDatabaseFile(pending) !== null) {
    fs.rmSync(pending, { force: true });
    return 'rejected';
  }
  if (fs.existsSync(dbFile)) {
    // Keep the data being replaced so a restore can itself be undone.
    fs.mkdirSync(backupDir, { recursive: true });
    fs.copyFileSync(dbFile, path.join(backupDir, `thronebound-${stamp(Date.now())}-pre-restore.sqlite`));
  }
  removeDbFiles(dbFile);
  fs.renameSync(pending, dbFile);
  return 'applied';
}

export interface OpenResult {
  db: DatabaseSync;
  recovery: 'none' | 'restored-from-backup' | 'started-fresh';
  quarantinedFile?: string;
}

/**
 * Open the database; if it is corrupt, set it aside and fall back to the newest good backup.
 * Invariant: no handle on the damaged file is open when it is renamed.
 */
export function openWithRecovery(dbFile: string, backupDir: string, factory: DatabaseFactory = defaultFactory): OpenResult {
  let failure: unknown;
  let db: DatabaseSync | null = null;
  try {
    db = openDatabase(dbFile, factory); // closes its own handle if it throws
    const quick = db.prepare('PRAGMA quick_check').get() as { quick_check: string };
    if (quick.quick_check === 'ok') return { db, recovery: 'none' };
    failure = new Error('quick_check failed');
  } catch (err) {
    failure = err;
  }
  closeQuietly(db); // the integrity check may have failed after the open succeeded
  db = null;

  if (failure instanceof Error && /newer version of Thronebound/.test(failure.message)) throw failure;

  let quarantinedFile: string | undefined;
  if (fs.existsSync(dbFile)) {
    quarantinedFile = path.join(path.dirname(dbFile), `thronebound.corrupt-${stamp(Date.now())}.sqlite`);
    fs.renameSync(dbFile, quarantinedFile);
    for (const suffix of ['-wal', '-shm']) fs.rmSync(dbFile + suffix, { force: true });
  }
  for (const b of listBackups(backupDir)) {
    if (validateDatabaseFile(b.file) === null) {
      fs.copyFileSync(b.file, dbFile);
      return { db: openDatabase(dbFile, factory), recovery: 'restored-from-backup', quarantinedFile };
    }
  }
  return { db: openDatabase(dbFile, factory), recovery: 'started-fresh', quarantinedFile };
}
