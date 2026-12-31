/**
 * The runtime is everything that is NOT Electron UI: database, services,
 * settings and the deadline clock. It is created once at start-up and can be
 * created again in tests/self-test to simulate an application restart.
 */
import path from 'node:path';
import crypto from 'node:crypto';
import { DeadlineClock } from '../core/clock';
import { CountdownService } from '../core/countdown-service';
import { TaskService } from '../core/task-service';
import { SqliteTaskRepository } from './sqlite-task-repository';
import { RoutineStore } from './routine-store';
import { getSystemTimeZone } from '../core/timezone';
import { applyPendingRestore, autoBackupIfDue, openWithRecovery } from './database';
import { SettingsStore } from './settings-store';
import { SqliteCountdownRepository } from './sqlite-repository';
import { log } from './logger';
import type { DatabaseSync } from 'node:sqlite';

export interface Runtime {
  db: DatabaseSync;
  service: CountdownService;
  tasks: TaskService;
  routines: RoutineStore;
  settings: SettingsStore;
  clock: DeadlineClock;
  paths: { userData: string; dbFile: string; backupDir: string };
  recoveryNotice: string | null;
  dispose(): void;
}

export function createRuntime(userDataDir: string, now: () => number = Date.now): Runtime {
  const dbFile = path.join(userDataDir, 'thronebound.sqlite');
  const backupDir = path.join(userDataDir, 'backups');

  let notice: string | null = null;
  const restored = applyPendingRestore(dbFile, userDataDir, backupDir);
  if (restored === 'applied') notice = 'Your backup was restored.';
  if (restored === 'rejected') notice = 'The backup you chose could not be used, so nothing was changed.';

  const opened = openWithRecovery(dbFile, backupDir);
  if (opened.recovery === 'restored-from-backup') {
    notice = 'Your data file was damaged. Thronebound restored the most recent backup. The damaged file was kept next to it.';
  } else if (opened.recovery === 'started-fresh') {
    notice = 'Your data file was damaged and no backup was available. Thronebound started with empty data. The damaged file was kept.';
  }
  if (notice) log('warn', notice, { recovery: opened.recovery, quarantined: opened.quarantinedFile });

  const db = opened.db;
  try {
    autoBackupIfDue(db, backupDir, now());
  } catch (err) {
    log('error', 'automatic backup failed', err);
  }

  const service = new CountdownService(new SqliteCountdownRepository(db), {
    now,
    newId: () => crypto.randomUUID(),
    systemZone: getSystemTimeZone,
  });
  const settings = new SettingsStore(db);
  const tasks = new TaskService(new SqliteTaskRepository(db), {
    now,
    newId: () => crypto.randomUUID(),
    systemZone: getSystemTimeZone,
    // With Game Mode off, a passed deadline is recorded as overdue only: no character consequence.
    consequences: () => ({ enabled: settings.get().app.gameMode && settings.get().app.consequences.enabled }),
  });
  const routines = new RoutineStore(db, { now, zone: getSystemTimeZone });
  routines.sync();
  const clock = new DeadlineClock(
    [service.asDeadlineSource(), tasks.asDeadlineSource(), routines.asDeadlineSource()],
    {
      now,
      setTimeout: (fn, ms) => setTimeout(fn, ms),
      clearTimeout: (h) => clearTimeout(h as NodeJS.Timeout),
      systemZone: getSystemTimeZone,
      onError: (err) => log('error', 'deadline clock error', err),
    },
  );
  service.onChanged(() => clock.poke());
  tasks.onChanged(() => clock.poke());
  routines.onChanged(() => clock.poke());

  return {
    db,
    service,
    tasks,
    routines,
    settings,
    clock,
    paths: { userData: userDataDir, dbFile, backupDir },
    recoveryNotice: notice,
    dispose() {
      clock.stop();
      try {
        db.close();
      } catch {
        /* already closed */
      }
    },
  };
}
