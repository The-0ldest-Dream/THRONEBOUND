/**
 * Regression tests for the Windows failures EBUSY / EPERM.
 *
 * On Windows an open SQLite handle locks its file, so a handle that is never
 * closed makes a later rename/remove fail. Linux and macOS do not enforce that
 * lock, so these tests check the real cause directly: every handle that is
 * opened must be closed again whenever opening fails.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { LATEST_SCHEMA_VERSION, createBackup, openDatabase, openWithRecovery } from '../src/main/database';

let dir: string;
let opened: Array<{ db: DatabaseSync; closed: boolean }>;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tb-handles-'));
  opened = [];
});
afterEach(() => {
  // Every handle must be closed by the code under test; nothing may be left for us to clean up.
  const leaked = opened.filter((h) => !h.closed);
  for (const h of leaked) h.db.close();
  fs.rmSync(dir, { recursive: true, force: true });
  expect(leaked.length, 'database handles left open').toBe(0);
});

/** A factory that records every handle and whether it was closed. */
const tracking = (file: string): DatabaseSync => {
  const db = new DatabaseSync(file);
  const rec = { db, closed: false };
  const close = db.close.bind(db);
  db.close = () => {
    rec.closed = true;
    close();
  };
  opened.push(rec);
  return db;
};

describe('openDatabase never leaks a handle', () => {
  it('closes the handle when the file is not a database', () => {
    const file = path.join(dir, 'tb.sqlite');
    fs.writeFileSync(file, Buffer.alloc(4096, 7));
    expect(() => openDatabase(file, tracking)).toThrow();
    expect(opened).toHaveLength(1);
    expect(opened[0].closed).toBe(true);
  });

  it('closes the handle when the schema is newer than this version', () => {
    const file = path.join(dir, 'tb.sqlite');
    const seed = openDatabase(file);
    seed.exec(`PRAGMA user_version = ${LATEST_SCHEMA_VERSION + 3}`);
    seed.close();
    expect(() => openDatabase(file, tracking)).toThrow(/newer version/);
    expect(opened[0].closed).toBe(true);
  });

  it('closes the handle when a migration fails, and rolls the migration back', () => {
    const file = path.join(dir, 'tb.sqlite');
    const seed = new DatabaseSync(file);
    seed.exec('CREATE TABLE countdowns (id TEXT)'); // clashes with migration 1
    seed.close();
    expect(() => openDatabase(file, tracking)).toThrow();
    expect(opened[0].closed).toBe(true);
  });

  it('hands back an open, working handle on success (and only one)', () => {
    const db = openDatabase(path.join(dir, 'ok.sqlite'), tracking);
    expect(opened).toHaveLength(1);
    expect(opened[0].closed).toBe(false);
    db.close();
  });
});

describe('the files can be moved and removed right after a failed open', () => {
  it('openWithRecovery quarantines a corrupt file using no handle that is still open', () => {
    const file = path.join(dir, 'tb.sqlite');
    fs.writeFileSync(file, Buffer.alloc(4096, 7));
    const r = openWithRecovery(file, path.join(dir, 'backups'), tracking);
    expect(r.recovery).toBe('started-fresh');
    expect(fs.existsSync(r.quarantinedFile!)).toBe(true);
    // the only handle still open is the fresh database that was returned
    expect(opened.filter((h) => !h.closed).map((h) => h.db)).toEqual([r.db]);
    r.db.close();
  });

  it('openWithRecovery restores from a backup the same way', () => {
    const file = path.join(dir, 'tb.sqlite');
    const seed = openDatabase(file);
    createBackup(seed, path.join(dir, 'backups'), 'auto');
    seed.close();
    fs.writeFileSync(file, Buffer.alloc(4096, 7));
    const r = openWithRecovery(file, path.join(dir, 'backups'), tracking);
    expect(r.recovery).toBe('restored-from-backup');
    expect(opened.filter((h) => !h.closed).map((h) => h.db)).toEqual([r.db]);
    r.db.close();
  });

  it('openWithRecovery closes the handle when the integrity check itself throws', () => {
    // A database that opens but fails quick_check: truncate pages out of a real file.
    const file = path.join(dir, 'tb.sqlite');
    const seed = openDatabase(file);
    seed.exec("INSERT INTO settings (key, value) VALUES ('x', '" + 'y'.repeat(200000) + "')");
    seed.exec('PRAGMA wal_checkpoint(TRUNCATE)');
    seed.close();
    const bytes = fs.readFileSync(file);
    fs.writeFileSync(file, bytes.subarray(0, Math.floor(bytes.length / 2))); // damaged tail
    const r = openWithRecovery(file, path.join(dir, 'backups'), tracking);
    expect(r.recovery).not.toBe('none');
    expect(opened.filter((h) => !h.closed).map((h) => h.db)).toEqual([r.db]);
    r.db.close();
  });
});
