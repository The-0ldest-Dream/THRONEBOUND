import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  LATEST_SCHEMA_VERSION, exportDatabase, applyPendingRestore, autoBackupIfDue, createBackup, getUserVersion, listBackups, openDatabase,
  openWithRecovery, pruneBackups, stageRestore, validateDatabaseFile,
} from '../src/main/database';
import { SqliteCountdownRepository } from '../src/main/sqlite-repository';
import { CountdownService } from '../src/core/countdown-service';
import { SettingsStore } from '../src/main/settings-store';
import { DEFAULT_SETTINGS, applySettingsPatch, sanitizeSettings } from '../src/core/settings';

let dir: string;
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tb-')); });
afterEach(() => { fs.rmSync(dir, { recursive: true, force: true }); });

const svc = (db: DatabaseSync, now = Date.parse('2026-12-19T10:00:00Z')) =>
  new CountdownService(new SqliteCountdownRepository(db), { now: () => now, newId: () => crypto.randomUUID(), systemZone: () => 'UTC' });
const add = (db: DatabaseSync, title = 'Final Deadline') =>
  svc(db).create({ title, localDate: '2027-12-31', localTime: '23:59', timeZone: 'UTC', notifyBeforeMs: [86400000] });

describe('persistence', () => {
  it('survives closing and reopening the database', () => {
    const file = path.join(dir, 'tb.sqlite');
    const db = openDatabase(file);
    const created = add(db);
    if (!created.ok) throw new Error();
    db.close();
    const db2 = openDatabase(file);
    const list = svc(db2).list();
    expect(list).toHaveLength(1);
    expect(list[0].title).toBe('Final Deadline');
    expect(list[0].targetTimestamp).toBe(Date.parse('2027-12-31T23:59:00Z'));
    expect(list[0].isPrimary).toBe(true);
    expect(getUserVersion(db2)).toBe(LATEST_SCHEMA_VERSION);
    db2.close();
  });

  it('refuses data from a newer schema instead of damaging it', () => {
    const file = path.join(dir, 'tb.sqlite');
    const db = openDatabase(file);
    db.exec(`PRAGMA user_version = ${LATEST_SCHEMA_VERSION + 5}`);
    db.close();
    expect(() => openDatabase(file)).toThrow(/newer version/); // openDatabase now closes its own handle on failure
  });

  it('keeps the database consistent when a transaction fails midway', () => {
    const db = openDatabase(path.join(dir, 'tb.sqlite'));
    const repo = new SqliteCountdownRepository(db);
    expect(() => repo.transaction(() => { repo.setPrimary(null); throw new Error('boom'); })).toThrow('boom');
    add(db);
    expect(svc(db).list()).toHaveLength(1);
    db.close();
  });
});

describe('settings', () => {
  it('rejects bad values and clamps ranges', () => {
    const s = sanitizeSettings({ overlay: { width: 99999, height: -4, opacity: 7, anchor: 'middle', glow: { color: 'red', intensity: 500 } } });
    expect(s.overlay.width).toBe(1400);
    expect(s.overlay.height).toBe(28);
    expect(s.overlay.opacity).toBe(1);
    expect(s.overlay.anchor).toBe('top-right');
    expect(s.overlay.glow.color).toBe(DEFAULT_SETTINGS.overlay.glow.color);
    expect(s.overlay.glow.intensity).toBe(100);
  });
  it('patches merge deeply and persist', () => {
    const file = path.join(dir, 'tb.sqlite');
    const db = openDatabase(file);
    const store = new SettingsStore(db);
    store.update({ overlay: { glow: { animate: false }, layout: 'compact' } });
    expect(store.get().overlay.glow.color).toBe(DEFAULT_SETTINGS.overlay.glow.color);
    db.close();
    const db2 = openDatabase(file);
    const store2 = new SettingsStore(db2);
    expect(store2.get().overlay.glow.animate).toBe(false);
    expect(store2.get().overlay.layout).toBe('compact');
    db2.close();
    expect(applySettingsPatch(DEFAULT_SETTINGS, { overlay: { pinned: 'yes' } }).overlay.pinned).toBe(false);
  });
});

describe('backups and recovery', () => {
  it('creates, lists and prunes backups; daily auto backup is only taken when due', () => {
    const db = openDatabase(path.join(dir, 'tb.sqlite'));
    add(db);
    const bdir = path.join(dir, 'backups');
    const t0 = Date.parse('2026-12-19T10:00:00Z');
    expect(autoBackupIfDue(db, bdir, t0)).not.toBeNull();
    fs.utimesSync(listBackups(bdir)[0].file, t0 / 1000, t0 / 1000);
    expect(autoBackupIfDue(db, bdir, t0 + 3600_000)).toBeNull();
    expect(autoBackupIfDue(db, bdir, t0 + 25 * 3600_000)).not.toBeNull();
    for (let i = 0; i < 20; i++) createBackup(db, bdir, 'auto', t0 + i * 1000 * 60);
    pruneBackups(bdir, 5);
    expect(listBackups(bdir).filter((b) => b.kind === 'auto')).toHaveLength(5);
    expect(validateDatabaseFile(listBackups(bdir)[0].file)).toBeNull();
    db.close();
  });

  it('restores a backup at next start and keeps the replaced data', () => {
    const file = path.join(dir, 'tb.sqlite');
    const bdir = path.join(dir, 'backups');
    const db = openDatabase(file);
    add(db, 'Before backup');
    const backup = createBackup(db, bdir, 'manual');
    add(db, 'After backup');
    db.close();
    expect(stageRestore(backup, dir)).toBeNull();
    expect(applyPendingRestore(file, dir, bdir)).toBe('applied');
    const restored = openDatabase(file);
    expect(svc(restored).list().map((c) => c.title)).toEqual(['Before backup']);
    expect(listBackups(bdir).some((b) => b.kind === 'pre-restore')).toBe(true);
    restored.close();
  });

  it('rejects a bad restore file without touching current data', () => {
    const junk = path.join(dir, 'junk.sqlite');
    fs.writeFileSync(junk, 'this is not a database at all');
    expect(stageRestore(junk, dir)).not.toBeNull();
    expect(applyPendingRestore(path.join(dir, 'tb.sqlite'), dir, path.join(dir, 'b'))).toBe('none');
  });

  it('recovers from a corrupt database using the newest good backup', () => {
    const file = path.join(dir, 'tb.sqlite');
    const bdir = path.join(dir, 'backups');
    const db = openDatabase(file);
    add(db, 'Precious');
    createBackup(db, bdir, 'auto');
    db.close();
    fs.writeFileSync(file, Buffer.alloc(4096, 7)); // smash it
    fs.rmSync(file + '-wal', { force: true });
    const r = openWithRecovery(file, bdir);
    expect(r.recovery).toBe('restored-from-backup');
    expect(fs.existsSync(r.quarantinedFile!)).toBe(true);
    expect(svc(r.db).list().map((c) => c.title)).toEqual(['Precious']);
    r.db.close();
  });

  it('starts fresh (and keeps the damaged file) when there is no usable backup', () => {
    const file = path.join(dir, 'tb.sqlite');
    fs.writeFileSync(file, Buffer.alloc(4096, 7));
    const r = openWithRecovery(file, path.join(dir, 'none'));
    expect(r.recovery).toBe('started-fresh');
    expect(fs.existsSync(r.quarantinedFile!)).toBe(true);
    expect(svc(r.db).list()).toEqual([]);
    r.db.close();
  });
});

describe('export and import', () => {
  it('an exported file is a complete, valid copy that opens elsewhere with tasks and checkpoints intact', () => {
    const db = openDatabase(path.join(dir, 'tb.sqlite'));
    add(db, 'Exported countdown');
    db.prepare("INSERT INTO tasks (id,title,created_at,updated_at,sort_order) VALUES ('t1','A task',1,1,1)").run();
    const out = path.join(dir, 'export.sqlite');
    fs.writeFileSync(out, 'old file that must be replaced');
    exportDatabase(db, out);
    expect(validateDatabaseFile(out)).toBeNull();
    const copy = openDatabase(out);
    expect(svc(copy).list().map((c) => c.title)).toEqual(['Exported countdown']);
    expect(copy.prepare('SELECT title FROM tasks').all()).toEqual([{ title: 'A task' }]);
    copy.close();
    // importing it elsewhere goes through the same staged restore as a backup
    expect(stageRestore(out, dir)).toBeNull();
    db.close();
  });
});

describe('default theme', () => {
  it('is Crimson Oath on a fresh install, and existing installations keep what they had', () => {
    const fresh = openDatabase(path.join(dir, 'fresh.sqlite'));
    expect(new SettingsStore(fresh).get().app.themeId).toBe('crimson-oath');
    fresh.close();
    const used = openDatabase(path.join(dir, 'used.sqlite'));
    add(used);
    expect(new SettingsStore(used).get().app.themeId).toBe('obsidian-gilded');
    used.close();
    const picked = openDatabase(path.join(dir, 'picked.sqlite'));
    add(picked);
    new SettingsStore(picked).update({ app: { themeId: 'frostbound' } });
    expect(new SettingsStore(picked).get().app.themeId).toBe('frostbound');
    picked.close();
  });
});
