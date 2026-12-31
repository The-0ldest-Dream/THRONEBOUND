/**
 * Preload script: the only bridge between the web pages and the main process.
 * It runs sandboxed, so it cannot import other files at runtime (type imports
 * are erased). Channel names are repeated here; tests keep them in sync with
 * src/core/api.ts.
 */
import { contextBridge, ipcRenderer } from 'electron';
import type { AppState, ReachedPayload, ThroneboundApi } from '../core/api';

const CH = {
  getState: 'state:get',
  stateChanged: 'state:changed',
  resync: 'clock:resync',
  goHome: 'app:goHome',
  reached: 'countdown:reached',
  create: 'countdowns:create',
  update: 'countdowns:update',
  archive: 'countdowns:archive',
  restore: 'countdowns:restore',
  remove: 'countdowns:remove',
  setPrimary: 'countdowns:setPrimary',
  history: 'countdowns:history',
  taskCreate: 'tasks:create',
  taskUpdate: 'tasks:update',
  taskComplete: 'tasks:complete',
  taskReopen: 'tasks:reopen',
  taskArchive: 'tasks:archive',
  taskRestore: 'tasks:restore',
  taskMove: 'tasks:move',
  taskRemove: 'tasks:remove',
  taskHistory: 'tasks:history',
  taskAcknowledge: 'tasks:acknowledge',
  updateSettings: 'settings:update',
  dragBegin: 'overlay:dragBegin',
  dragEnd: 'overlay:dragEnd',
  overlayMenu: 'overlay:contextMenu',
  openMain: 'app:openMain',
  displays: 'app:displays',
  appInfo: 'app:info',
  backupsList: 'backups:list',
  backupCreate: 'backups:create',
  backupRestore: 'backups:restore',
  backupOpenFolder: 'backups:openFolder',
  assetList: 'assets:list',
  assetData: 'assets:data',
  assetAdd: 'assets:add',
  assetUpdate: 'assets:update',
  assetReplace: 'assets:replace',
  assetDuplicate: 'assets:duplicate',
  assetRemove: 'assets:remove',
  routineSave: 'routines:save',
  routineCheck: 'routines:check',
  routinePause: 'routines:pause',
  routineRemove: 'routines:remove',
  dataExport: 'data:export',
  dataImport: 'data:import',
} as const;

function subscribe<T>(channel: string, cb: (payload: T) => void): () => void {
  const handler = (_e: unknown, payload: T): void => cb(payload);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
}

const api: ThroneboundApi = {
  getState: () => ipcRenderer.invoke(CH.getState),
  onState: (cb) => subscribe<AppState>(CH.stateChanged, cb),
  onGoHome: (cb) => subscribe<void>(CH.goHome, () => cb()),
  onResync: (cb) => subscribe<void>(CH.resync, () => cb()),
  onReached: (cb) => subscribe<ReachedPayload>(CH.reached, cb),
  countdowns: {
    create: (input) => ipcRenderer.invoke(CH.create, input),
    update: (id, patch) => ipcRenderer.invoke(CH.update, id, patch),
    archive: (id) => ipcRenderer.invoke(CH.archive, id),
    restore: (id) => ipcRenderer.invoke(CH.restore, id),
    remove: (id) => ipcRenderer.invoke(CH.remove, id),
    setPrimary: (id) => ipcRenderer.invoke(CH.setPrimary, id),
    history: (id) => ipcRenderer.invoke(CH.history, id),
  },
  tasks: {
    create: (input) => ipcRenderer.invoke(CH.taskCreate, input),
    update: (id, patch) => ipcRenderer.invoke(CH.taskUpdate, id, patch),
    complete: (id, opts) => ipcRenderer.invoke(CH.taskComplete, id, opts),
    reopen: (id) => ipcRenderer.invoke(CH.taskReopen, id),
    archive: (id) => ipcRenderer.invoke(CH.taskArchive, id),
    restore: (id) => ipcRenderer.invoke(CH.taskRestore, id),
    move: (id, parentId, beforeId) => ipcRenderer.invoke(CH.taskMove, id, parentId, beforeId ?? null),
    remove: (id) => ipcRenderer.invoke(CH.taskRemove, id),
    history: (id) => ipcRenderer.invoke(CH.taskHistory, id),
    acknowledge: (ids) => ipcRenderer.invoke(CH.taskAcknowledge, ids),
  },
  assets: {
    list: () => ipcRenderer.invoke(CH.assetList),
    data: (id) => ipcRenderer.invoke(CH.assetData, id),
    add: (name, category, bytes) => ipcRenderer.invoke(CH.assetAdd, name, category, bytes),
    update: (id, patch) => ipcRenderer.invoke(CH.assetUpdate, id, patch),
    replace: (id, bytes) => ipcRenderer.invoke(CH.assetReplace, id, bytes),
    duplicate: (id) => ipcRenderer.invoke(CH.assetDuplicate, id),
    remove: (id) => ipcRenderer.invoke(CH.assetRemove, id),
  },
  routines: {
    save: (input, id) => ipcRenderer.invoke(CH.routineSave, input, id),
    check: (id, itemId, done) => ipcRenderer.invoke(CH.routineCheck, id, itemId, done),
    pause: (id, paused) => ipcRenderer.invoke(CH.routinePause, id, paused),
    remove: (id) => ipcRenderer.invoke(CH.routineRemove, id),
  },
  settings: { update: (patch) => ipcRenderer.invoke(CH.updateSettings, patch) },
  overlay: {
    beginDrag: (mode) => ipcRenderer.send(CH.dragBegin, mode),
    endDrag: () => ipcRenderer.send(CH.dragEnd),
    contextMenu: () => ipcRenderer.send(CH.overlayMenu),
  },
  app: {
    openMain: () => ipcRenderer.send(CH.openMain),
    info: () => ipcRenderer.invoke(CH.appInfo),
    displays: () => ipcRenderer.invoke(CH.displays),
  },
  backups: {
    list: () => ipcRenderer.invoke(CH.backupsList),
    create: () => ipcRenderer.invoke(CH.backupCreate),
    restore: (name) => ipcRenderer.invoke(CH.backupRestore, name),
    openFolder: () => ipcRenderer.send(CH.backupOpenFolder),
    exportTo: () => ipcRenderer.invoke(CH.dataExport),
    importFrom: () => ipcRenderer.invoke(CH.dataImport),
  },
};

contextBridge.exposeInMainWorld('thronebound', api);
