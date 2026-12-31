import type { RoutineInput, RoutineView } from './routines';
import type { Asset, AssetCategory, AssetPatch } from './assets';
import type { Countdown, CountdownEvent, CountdownInput, CountdownPatch, Result } from './types';
import type { Settings, SettingsPatch } from './settings';
import type { CharacterView, ConsequenceEvent, Task, TaskEvent, TaskInput, TaskPatch } from './task-types';

/** IPC channel names. The preload script keeps its own copy; tests assert they match. */
export const CH = {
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

export interface AppState {
  countdowns: Countdown[];
  tasks: Task[];
  character: CharacterView;
  routines: RoutineView[];
  /** Today's date (YYYY-MM-DD) as the main process sees it. */
  today: string;
  settings: Settings;
}

export interface DisplayInfo {
  id: number;
  label: string;
  primary: boolean;
  width: number;
  height: number;
}

export interface BackupItem {
  name: string;
  kind: 'auto' | 'manual' | 'pre-restore';
  createdAt: number;
  sizeBytes: number;
}

export interface AppInfo {
  version: string;
  platform: string;
  systemZone: string;
  userDataDir: string;
  portable: boolean;
  /** Running from source (npm run dev), not an installed build. */
  isDev: boolean;
  startupSupported: boolean;
  recoveryNotice: string | null;
}

export interface ReachedPayload {
  id: string;
  title: string;
  missedWhileAway: boolean;
}

/** The API exposed to renderers as `window.thronebound`. */
export interface ThroneboundApi {
  getState(): Promise<AppState>;
  onState(cb: (s: AppState) => void): () => void;
  onResync(cb: () => void): () => void;
  /** The main window was reopened: land on Home. */
  onGoHome(cb: () => void): () => void;
  onReached(cb: (p: ReachedPayload) => void): () => void;
  countdowns: {
    create(input: CountdownInput): Promise<Result<Countdown>>;
    update(id: string, patch: CountdownPatch): Promise<Result<Countdown>>;
    archive(id: string): Promise<Result<Countdown>>;
    restore(id: string): Promise<Result<Countdown>>;
    remove(id: string): Promise<Result<true>>;
    setPrimary(id: string): Promise<Result<Countdown>>;
    history(id: string): Promise<CountdownEvent[]>;
  };
  tasks: {
    create(input: TaskInput): Promise<Result<Task>>;
    update(id: string, patch: TaskPatch): Promise<Result<Task>>;
    complete(id: string, opts?: { withSubtasks?: boolean }): Promise<Result<Task>>;
    reopen(id: string): Promise<Result<Task>>;
    archive(id: string): Promise<Result<Task>>;
    restore(id: string): Promise<Result<Task>>;
    move(id: string, parentId: string | null, beforeId?: string | null): Promise<Result<Task>>;
    remove(id: string): Promise<Result<{ deleted: number }>>;
    history(id: string): Promise<{ events: TaskEvent[]; consequences: ConsequenceEvent[] }>;
    acknowledge(ids: number[]): Promise<void>;
  };
  assets: {
    list(): Promise<Asset[]>;
    data(id: string): Promise<string | null>;
    add(name: string, category: AssetCategory, bytes: Uint8Array): Promise<Result<Asset>>;
    update(id: string, patch: AssetPatch): Promise<Result<Asset>>;
    replace(id: string, bytes: Uint8Array): Promise<Result<Asset>>;
    duplicate(id: string): Promise<Result<Asset>>;
    remove(id: string): Promise<boolean>;
  };
  routines: {
    save(input: RoutineInput, id?: string): Promise<Result<string>>;
    check(id: string, itemId: string, done: boolean): Promise<boolean>;
    pause(id: string, paused: boolean): Promise<void>;
    remove(id: string): Promise<boolean>;
  };
  settings: { update(patch: SettingsPatch): Promise<Settings> };
  overlay: { beginDrag(mode: 'move' | 'resize'): void; endDrag(): void; contextMenu(): void };
  app: {
    openMain(): void;
    info(): Promise<AppInfo>;
    displays(): Promise<DisplayInfo[]>;
  };
  backups: {
    list(): Promise<BackupItem[]>;
    create(): Promise<BackupItem | null>;
    restore(name: string): Promise<{ ok: boolean; message: string }>;
    openFolder(): void;
    exportTo(): Promise<{ ok: boolean; message: string }>;
    importFrom(): Promise<{ ok: boolean; message: string }>;
  };
}
