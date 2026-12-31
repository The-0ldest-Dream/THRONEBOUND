import { BrowserWindow, dialog, ipcMain, screen, shell, app, type IpcMainEvent, type IpcMainInvokeEvent } from 'electron';
import { CH, type AppInfo, type BackupItem, type DisplayInfo } from '../core/api';
import { getSystemTimeZone } from '../core/timezone';
import { AssetStore } from './asset-store';
import { createBackup, exportDatabase, listBackups, stageRestore, validateDatabaseFile } from './database';
import { log } from './logger';
import type { OverlayManager } from './overlay-manager';
import type { Runtime } from './runtime';

export interface IpcContext {
  runtime: () => Runtime;
  overlay: OverlayManager;
  /** Allowed senders: only our own windows may call in. */
  isTrusted: (e: IpcMainEvent | IpcMainInvokeEvent) => boolean;
  openMain: () => void;
  isPortable: boolean;
  startupSupported: boolean;
  userDataDir: string;
}

const str = (v: unknown): string => (typeof v === 'string' ? v : '');

export function registerIpc(ctx: IpcContext): void {
  const guard =
    <A extends unknown[], R>(fn: (...args: A) => R) =>
    (e: IpcMainInvokeEvent, ...args: A): R => {
      if (!ctx.isTrusted(e)) throw new Error('Untrusted sender');
      return fn(...args);
    };
  const svc = () => ctx.runtime().service;

  const tasks = () => ctx.runtime().tasks;
  ipcMain.handle(CH.getState, guard(() => ({ countdowns: svc().list(), tasks: tasks().list(), routines: ctx.runtime().routines.list(), today: ctx.runtime().routines.today(), character: tasks().character(), settings: ctx.runtime().settings.get() })));
  ipcMain.handle(CH.taskCreate, guard((input: unknown) => tasks().create((input ?? {}) as never)));
  ipcMain.handle(CH.taskUpdate, guard((id: unknown, patch: unknown) => tasks().update(str(id), (patch ?? {}) as never)));
  ipcMain.handle(CH.taskComplete, guard((id: unknown, opts: unknown) => tasks().complete(str(id), { withSubtasks: Boolean((opts as { withSubtasks?: unknown } | null)?.withSubtasks) })));
  ipcMain.handle(CH.taskMove, guard((id: unknown, parentId: unknown, beforeId: unknown) => tasks().move(str(id), typeof parentId === 'string' ? parentId : null, typeof beforeId === 'string' ? beforeId : null)));
  ipcMain.handle(CH.taskRemove, guard((id: unknown) => tasks().remove(str(id))));
  ipcMain.handle(CH.taskReopen, guard((id: unknown) => tasks().reopen(str(id))));
  ipcMain.handle(CH.taskArchive, guard((id: unknown) => tasks().archive(str(id))));
  ipcMain.handle(CH.taskRestore, guard((id: unknown) => tasks().restore(str(id))));
  ipcMain.handle(CH.taskHistory, guard((id: unknown) => tasks().history(str(id))));
  ipcMain.handle(CH.taskAcknowledge, guard((ids: unknown) => tasks().acknowledge(Array.isArray(ids) ? ids.filter((x): x is number => Number.isInteger(x)) : [])));
  ipcMain.handle(CH.create, guard((input: unknown) => svc().create(input as never)));
  ipcMain.handle(CH.update, guard((id: unknown, patch: unknown) => svc().update(str(id), (patch ?? {}) as never)));
  ipcMain.handle(CH.archive, guard((id: unknown) => svc().archive(str(id))));
  ipcMain.handle(CH.restore, guard((id: unknown) => svc().restore(str(id))));
  ipcMain.handle(CH.remove, guard((id: unknown) => svc().remove(str(id))));
  ipcMain.handle(CH.setPrimary, guard((id: unknown) => svc().setPrimary(str(id))));
  ipcMain.handle(CH.history, guard((id: unknown) => svc().history(str(id))));
  ipcMain.handle(CH.updateSettings, guard((patch: unknown) => ctx.runtime().settings.update(patch)));

  ipcMain.handle(
    CH.displays,
    guard((): DisplayInfo[] => {
      const primary = screen.getPrimaryDisplay().id;
      return screen.getAllDisplays().map((d, i) => ({
        id: d.id,
        label: `Display ${i + 1}${d.id === primary ? ' (primary)' : ''}`,
        primary: d.id === primary,
        width: d.size.width,
        height: d.size.height,
      }));
    }),
  );

  ipcMain.handle(
    CH.appInfo,
    guard(
      (): AppInfo => ({
        version: app.getVersion(),
        platform: process.platform,
        systemZone: getSystemTimeZone(),
        userDataDir: ctx.userDataDir,
        portable: ctx.isPortable,
        isDev: !app.isPackaged,
        startupSupported: ctx.startupSupported,
        recoveryNotice: ctx.runtime().recoveryNotice,
      }),
    ),
  );

  const toItem = (b: ReturnType<typeof listBackups>[number]): BackupItem => ({ name: b.name, kind: b.kind, createdAt: b.createdAt, sizeBytes: b.sizeBytes });
  ipcMain.handle(CH.backupsList, guard(() => listBackups(ctx.runtime().paths.backupDir).map(toItem)));
  ipcMain.handle(
    CH.backupCreate,
    guard(() => {
      const rt = ctx.runtime();
      try {
        createBackup(rt.db, rt.paths.backupDir, 'manual');
        return listBackups(rt.paths.backupDir).map(toItem)[0] ?? null;
      } catch (err) {
        log('error', 'manual backup failed', err);
        return null;
      }
    }),
  );
  ipcMain.handle(
    CH.backupRestore,
    guard(async (name: unknown) => {
      const rt = ctx.runtime();
      const backup = listBackups(rt.paths.backupDir).find((b) => b.name === str(name));
      if (!backup) return { ok: false, message: 'That backup no longer exists.' };
      // The themed confirmation dialog in the window has already asked the user.
      const problem = stageRestore(backup.file, rt.paths.userData);
      if (problem) return { ok: false, message: problem };
      app.relaunch();
      app.exit(0);
      return { ok: true, message: 'Restarting…' };
    }),
  );

  ipcMain.handle(
    CH.dataExport,
    guard(async () => {
      const rt = ctx.runtime();
      const stamp = new Date().toISOString().slice(0, 10);
      const pick = await dialog.showSaveDialog({
        title: 'Export Thronebound data',
        defaultPath: `thronebound-export-${stamp}.sqlite`,
        filters: [{ name: 'Thronebound data', extensions: ['sqlite'] }],
      });
      if (pick.canceled || !pick.filePath) return { ok: false, message: 'Export cancelled.' };
      try {
        exportDatabase(rt.db, pick.filePath); // the dialog already asked about overwriting
        return { ok: true, message: `Exported to ${pick.filePath}` };
      } catch (err) {
        log('error', 'export failed', err);
        return { ok: false, message: 'The export could not be written. Choose another location.' };
      }
    }),
  );
  ipcMain.handle(
    CH.dataImport,
    guard(async () => {
      const rt = ctx.runtime();
      const pick = await dialog.showOpenDialog({ title: 'Import Thronebound data', properties: ['openFile'], filters: [{ name: 'Thronebound data', extensions: ['sqlite'] }] });
      if (pick.canceled || pick.filePaths.length === 0) return { ok: false, message: 'Import cancelled.' };
      const problem = validateDatabaseFile(pick.filePaths[0]);
      if (problem) return { ok: false, message: problem };
      const choice = await dialog.showMessageBox({
        type: 'warning', buttons: ['Import and restart', 'Cancel'], defaultId: 1, cancelId: 1, message: 'Replace your data with this file?',
        detail: 'Thronebound restarts with the imported data. Your current data is saved as a "pre-restore" backup first, so this can be undone.',
      });
      if (choice.response !== 0) return { ok: false, message: 'Import cancelled.' };
      const staged = stageRestore(pick.filePaths[0], rt.paths.userData);
      if (staged) return { ok: false, message: staged };
      app.relaunch();
      app.exit(0);
      return { ok: true, message: 'Restarting…' };
    }),
  );

  const routines = () => ctx.runtime().routines;
  ipcMain.handle(CH.routineSave, guard((input: unknown, id: unknown) => routines().save(input as never, typeof id === 'string' ? id : undefined)));
  ipcMain.handle(CH.routineCheck, guard((id: unknown, item: unknown, done: unknown) => routines().check(str(id), str(item), done === true)));
  ipcMain.handle(CH.routinePause, guard((id: unknown, paused: unknown) => routines().setPaused(str(id), paused === true)));
  ipcMain.handle(CH.routineRemove, guard((id: unknown) => routines().remove(str(id))));
  const assets = () => new AssetStore(ctx.runtime().db);
  ipcMain.handle(CH.assetList, guard(() => assets().list()));
  ipcMain.handle(CH.assetData, guard((id: unknown) => assets().dataUrl(str(id))));
  ipcMain.handle(CH.assetAdd, guard((name: unknown, category: unknown, bytes: unknown) => assets().add(str(name), category as never, bytes as Uint8Array)));
  ipcMain.handle(CH.assetUpdate, guard((id: unknown, patch: unknown) => assets().update(str(id), (patch ?? {}) as never)));
  ipcMain.handle(CH.assetReplace, guard((id: unknown, bytes: unknown) => assets().replace(str(id), bytes as Uint8Array)));
  ipcMain.handle(CH.assetDuplicate, guard((id: unknown) => assets().duplicate(str(id))));
  ipcMain.handle(CH.assetRemove, guard((id: unknown) => {
    const removed = assets().remove(str(id));
    const app = ctx.runtime().settings.get().app;
    // Never leave a setting pointing at an image that is gone.
    const patch = { ...(app.characterAssetId === id ? { characterAssetId: null } : {}), ...(app.backdropAssetId === id ? { backdropAssetId: null } : {}) };
    if (removed && Object.keys(patch).length) ctx.runtime().settings.update({ app: patch });
    return removed;
  }));

  const fromSender = (e: IpcMainEvent): BrowserWindow | undefined => ctx.overlay.windowFor(e.sender.id);
  const on = (channel: string, fn: (e: IpcMainEvent, ...a: unknown[]) => void): void => {
    ipcMain.on(channel, (e, ...a) => {
      if (ctx.isTrusted(e)) fn(e, ...a);
    });
  };
  on(CH.dragBegin, (e, mode) => {
    const w = fromSender(e);
    if (w && (mode === 'move' || mode === 'resize')) ctx.overlay.beginDrag(w, mode);
  });
  on(CH.dragEnd, () => ctx.overlay.endDrag());
  on(CH.overlayMenu, (e) => {
    const w = fromSender(e);
    if (w) ctx.overlay.showContextMenu(w);
  });
  on(CH.openMain, () => ctx.openMain());
  on(CH.backupOpenFolder, () => void shell.openPath(ctx.runtime().paths.backupDir));
}
