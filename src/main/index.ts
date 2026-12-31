import { app, BrowserWindow, Menu, Notification, Tray, nativeImage, powerMonitor, shell, dialog, type IpcMainEvent, type IpcMainInvokeEvent } from 'electron';
import path from 'node:path';
import { CH, type AppState, type ReachedPayload } from '../core/api';
import { formatDurationShort } from '../core/format';
import { initLogger, log } from './logger';
import { registerIpc } from './ipc';
import { OverlayManager, preloadPath, type PageLoader } from './overlay-manager';
import { createRuntime, type Runtime } from './runtime';
import type { Settings } from '../core/settings';

// ------------------------------------------------------------ environment

const DEV_URL = process.env.THRONEBOUND_DEV_URL;
const SELFTEST = process.env.THRONEBOUND_SELFTEST === '1';
const isPortable = Boolean(process.env.PORTABLE_EXECUTABLE_FILE);
const startHidden = process.argv.includes('--hidden');

if (process.env.THRONEBOUND_USER_DATA) app.setPath('userData', process.env.THRONEBOUND_USER_DATA);
// Matches the installer's appId so the taskbar groups our windows under one icon and notifications carry our name.
app.setAppUserModelId('com.thronebound.app');

/** The window icon: the multi-size .ico on Windows (taskbar, Alt-Tab), the PNG elsewhere. */
const appIconPath = (): string => path.join(__dirname, '..', '..', 'build', process.platform === 'win32' ? 'icon.ico' : 'icon.png');

const loader: PageLoader = {
  preload: preloadPath(),
  load(win, page) {
    const file = page === 'app' ? 'app/index.html' : 'countdown/index.html';
    if (DEV_URL) void win.loadURL(`${DEV_URL}/${file}`);
    else void win.loadFile(path.join(__dirname, '..', 'renderer', file));
  },
};

// ------------------------------------------------------------------ state

let runtime: Runtime;
let overlay: OverlayManager;
let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let quitting = false;
let unsubscribers: Array<() => void> = [];

const allWindows = (): BrowserWindow[] => [...overlay.allWindows(), ...(mainWindow && !mainWindow.isDestroyed() ? [mainWindow] : [])];

function broadcast(channel: string, payload?: unknown): void {
  for (const w of allWindows()) if (!w.webContents.isDestroyed()) w.webContents.send(channel, payload);
}

function currentState(): AppState {
  return { countdowns: runtime.service.list(), tasks: runtime.tasks.list(), routines: runtime.routines.list(), today: runtime.routines.today(), character: runtime.tasks.character(), settings: runtime.settings.get() };
}

function isTrusted(e: IpcMainEvent | IpcMainInvokeEvent): boolean {
  const url = e.senderFrame?.url ?? '';
  const ok = DEV_URL ? url.startsWith(DEV_URL) : url.startsWith('file://');
  return ok && allWindows().some((w) => w.webContents.id === e.sender.id);
}

// ------------------------------------------------------------ main window

function showMainWindow(): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    // Reopened after being closed to the tray (or minimised): start on Home. Nothing else is reset.
    if (!mainWindow.isVisible() || mainWindow.isMinimized()) mainWindow.webContents.send(CH.goHome);
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
    return;
  }
  const win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 880,
    minHeight: 560,
    title: 'Thronebound',
    backgroundColor: '#0d0b0e',
    icon: appIconPath(),
    show: false,
    webPreferences: { preload: loader.preload, contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  mainWindow = win;
  win.setMenuBarVisibility(false);
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.once('ready-to-show', () => win.show());
  win.on('close', (e) => {
    // Closing the window keeps the countdown running in the tray (unless the user turned that off).
    // In development the window really closes, so `npm run dev` never leaves a hidden copy running in the tray.
    if (!quitting && !DEV_URL && runtime.settings.get().app.minimizeToTray) {
      e.preventDefault();
      win.hide();
    }
  });
  win.on('closed', () => {
    mainWindow = null;
  });
  win.webContents.on('render-process-gone', (_e, d) => {
    log('error', 'main window renderer gone', d);
    if (!win.isDestroyed()) win.reload();
  });
  loader.load(win, 'app');
}

// ------------------------------------------------------------------- tray

function buildTray(): void {
  if (tray) return;
  // tray.png plus tray@1.5x / @2x / @3x sit side by side; Electron picks the one that matches the display scale.
  tray = new Tray(nativeImage.createFromPath(path.join(__dirname, '..', '..', 'resources', 'tray.png')));
  tray.setToolTip('Thronebound');
  tray.on('click', showMainWindow);
  refreshTrayMenu();
}

function refreshTrayMenu(): void {
  if (!tray) return;
  const s = runtime.settings.get();
  const setOverlay = (o: object): void => void runtime.settings.update({ overlay: o });
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Open Thronebound', click: showMainWindow },
      { type: 'separator' },
      { label: 'Show countdown widget', type: 'checkbox', checked: s.overlay.visible, click: (i) => setOverlay({ visible: i.checked }) },
      { label: 'Pin widget (lock position and size)', type: 'checkbox', checked: s.overlay.pinned, click: (i) => setOverlay({ pinned: i.checked }) },
      { label: 'Keep widget on top', type: 'checkbox', checked: s.overlay.alwaysOnTop, click: (i) => setOverlay({ alwaysOnTop: i.checked }) },
      { type: 'separator' },
      { label: 'Quit Thronebound', click: quitApp },
    ]),
  );
}

function quitApp(): void {
  quitting = true;
  app.quit();
}

// ------------------------------------------------------- startup at login

function applyLoginItem(s: Settings): void {
  // Only meaningful for an installed build; a dev run or portable exe would register the wrong path.
  if (!app.isPackaged || isPortable || process.platform !== 'win32') return;
  app.setLoginItemSettings({ openAtLogin: s.app.startWithWindows, args: ['--hidden'] });
}

// ----------------------------------------------------------- wiring a runtime

function attachRuntime(rt: Runtime): void {
  unsubscribers.forEach((u) => u());
  unsubscribers = [];
  runtime = rt;

  unsubscribers.push(
    rt.service.onChanged(() => broadcast(CH.stateChanged, currentState())),
    rt.settings.onChanged((s) => {
      broadcast(CH.stateChanged, currentState());
      applyLoginItem(s);
      refreshTrayMenu();
    }),
    rt.tasks.onChanged(() => broadcast(CH.stateChanged, currentState())),
    rt.routines.onChanged(() => broadcast(CH.stateChanged, currentState())),
    rt.clock.on('reached', (e) => {
      // A reminder that is more than an hour old (app was closed) is not worth a pop-up.
      if (e.sourceKind !== 'routine' || e.lateMs > 3_600_000 || !rt.settings.get().app.notifications.enabled || !Notification.isSupported()) return;
      new Notification({ title: rt.routines.name(e.id), body: 'Time for your routine.', silent: false }).show();
    }),
    rt.tasks.onConsequence((e) => {
      if (!rt.settings.get().app.notifications.enabled || !Notification.isSupported()) return;
      new Notification({
        title: e.mode === 'visual' ? `Missed deadline: ${e.taskTitle}` : `Your character has fallen: ${e.taskTitle}`,
        body: e.mode === 'visual' ? 'Visual only. No progress was lost.' : e.respawnCheckpointTitle ? `Respawned at checkpoint: ${e.respawnCheckpointTitle}` : 'Respawned at the start of the journey.',
        silent: false,
      }).show();
    }),
    rt.clock.on('resync', () => broadcast(CH.resync)),
    rt.clock.on('reached', (e) => {
      if (e.sourceKind !== 'countdown') return;
      const c = rt.service.list().find((x) => x.id === e.id);
      if (!c) return;
      const payload: ReachedPayload = { id: c.id, title: c.title, missedWhileAway: e.missedWhileAway };
      broadcast(CH.reached, payload);
      if (rt.settings.get().app.notifications.enabled && Notification.isSupported()) {
        new Notification({
          title: `Time's up: ${c.title}`,
          body: e.missedWhileAway ? 'This deadline passed while Thronebound was closed or the computer was asleep.' : 'The countdown has reached zero.',
          silent: false,
        }).show();
      }
    }),
    rt.clock.on('threshold', (e) => {
      if (e.sourceKind !== 'countdown') return;
      const c = rt.service.list().find((x) => x.id === e.id);
      if (!c || !rt.settings.get().app.notifications.enabled || !Notification.isSupported()) return;
      new Notification({ title: c.title, body: `${formatDurationShort(Math.round(e.remainingMs / 1000) * 1000)} left`, silent: true }).show();
    }),
  );
}

async function start(): Promise<void> {
  const userData = app.getPath('userData');
  initLogger(path.join(userData, 'logs'));
  log('info', `starting Thronebound ${app.getVersion()} on ${process.platform}`);

  Menu.setApplicationMenu(null);
  const rt = createRuntime(userData);
  overlay = new OverlayManager(rt.settings, loader);
  overlay.onOpenMain = showMainWindow;
  attachRuntime(rt);

  registerIpc({
    runtime: () => runtime,
    overlay,
    isTrusted,
    openMain: showMainWindow,
    isPortable,
    startupSupported: app.isPackaged && !isPortable && process.platform === 'win32',
    userDataDir: userData,
  });

  if (!SELFTEST) buildTray();
  overlay.sync();
  runtime.clock.start();
  applyLoginItem(runtime.settings.get());

  powerMonitor.on('resume', () => runtime.clock.handleResume());
  powerMonitor.on('unlock-screen', () => runtime.clock.handleResume());

  if (!startHidden && !rt.settings.get().app.startHidden && !SELFTEST) showMainWindow();
  if (rt.recoveryNotice && !SELFTEST) {
    void dialog.showMessageBox({ type: 'info', message: 'Thronebound restored your data', detail: rt.recoveryNotice });
  }

  if (SELFTEST) {
    const { runSelfTest } = await import('./selftest.js');
    await runSelfTest({
      userData,
      getRuntime: () => runtime,
      overlay,
      restart: () => {
        runtime.dispose();
        attachRuntime(createRuntime(userData));
        overlay.rebind(runtime.settings);
        runtime.clock.start();
        return runtime;
      },
      loader,
      mainWindow: () => mainWindow,
      showMainWindow,
    });
  }
}

// ---------------------------------------------------------------- lifecycle

if (!SELFTEST && !app.requestSingleInstanceLock()) {
  // Another Thronebound already owns this data folder (usually: it is still running in the system tray).
  // Exit at once, before Chromium's GPU process has a chance to touch the shared shader cache.
  process.stderr.write(
    'Thronebound is already running (look for its icon in the system tray). Asking that copy to show its window, then exiting.\n' +
      (DEV_URL ? 'Development tip: that copy is NOT this code. Right-click the tray icon, choose Quit, then run npm run dev again.\n' : ''),
  );
  app.exit(0);
} else {
  app.on('second-instance', () => {
    if (app.isReady()) showMainWindow();
  });
  app.on('window-all-closed', () => {
    /* the overlay and tray keep the app alive */
  });
  app.on('before-quit', () => {
    quitting = true;
  });
  app.on('will-quit', () => {
    overlay?.dispose();
    runtime?.dispose();
  });
  app.on('child-process-gone', (_e, d) => log('error', 'child process gone', d));
  process.on('uncaughtException', (err) => log('error', 'uncaughtException', err));
  process.on('unhandledRejection', (err) => log('error', 'unhandledRejection', err instanceof Error ? err : String(err)));
  app.whenReady().then(start).catch((err) => {
    log('error', 'failed to start', err);
    dialog.showErrorBox('Thronebound could not start', err instanceof Error ? err.message : String(err));
    app.exit(1);
  });
}
