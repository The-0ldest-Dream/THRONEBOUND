import { BrowserWindow, Menu, screen, type Display, type Rectangle } from 'electron';

export { boundsFor, marginsFor };
import path from 'node:path';
import { OVERLAY_LIMITS, type OverlaySettings, type Settings } from '../core/settings';
import { boundsFor, marginsFor } from '../core/overlay-geometry';
import type { SettingsStore } from './settings-store';
import { log } from './logger';

export interface PageLoader {
  load(win: BrowserWindow, page: 'countdown' | 'app'): void;
  preload: string;
}

interface DragState {
  mode: 'move' | 'resize';
  windowId: number;
  startCursor: { x: number; y: number };
  startBounds: Rectangle;
  timer: NodeJS.Timeout;
  deadline: NodeJS.Timeout;
}

/**
 * Owns the always-on-top countdown overlay window(s). It is independent of the
 * main window: it keeps running while the main window is closed or minimised.
 */
export class OverlayManager {
  private windows = new Map<number, BrowserWindow>(); // display id -> window
  private drag: DragState | null = null;
  private disposed = false;
  onOpenMain: () => void = () => undefined;
  private unsubscribeSettings: () => void = () => undefined;

  constructor(
    private settings: SettingsStore,
    private readonly loader: PageLoader,
  ) {
    const resync = (): void => this.sync();
    screen.on('display-added', resync);
    screen.on('display-removed', resync);
    screen.on('display-metrics-changed', resync);
    this.unsubscribeSettings = settings.onChanged(() => this.sync());
  }

  /** Point the overlay at a different settings store (used when the runtime is recreated). */
  rebind(settings: SettingsStore): void {
    this.unsubscribeSettings();
    this.settings = settings;
    this.unsubscribeSettings = settings.onChanged(() => this.sync());
    this.sync();
  }

  /** Create, move, show or hide windows so they match current settings and displays. */
  sync(): void {
    if (this.disposed) return;
    const o = this.settings.get().overlay;
    const targets = this.targetDisplays(o);

    for (const [id, win] of [...this.windows]) {
      if (!targets.some((d) => d.id === id) || !o.visible || win.isDestroyed()) {
        if (!win.isDestroyed()) win.destroy();
        this.windows.delete(id);
      }
    }
    if (!o.visible) return;

    for (const display of targets) {
      let win = this.windows.get(display.id);
      if (!win) {
        win = this.createWindow();
        this.windows.set(display.id, win);
      }
      this.applySettings(win, display, o);
    }
  }

  private targetDisplays(o: OverlaySettings): Display[] {
    const all = screen.getAllDisplays();
    if (o.allMonitors) return all;
    if (o.monitor === 'primary') return [screen.getPrimaryDisplay()];
    return [all.find((d) => d.id === o.monitor) ?? screen.getPrimaryDisplay()];
  }

  private createWindow(): BrowserWindow {
    const win = new BrowserWindow({
      show: false,
      frame: false,
      transparent: true,
      backgroundColor: '#00000000',
      hasShadow: false,
      skipTaskbar: true,
      focusable: false, // never steals keyboard focus
      resizable: false, // resizing is handled by our own grip (transparent windows cannot be resized natively on Windows)
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      width: 360,
      height: 96,
      webPreferences: {
        preload: this.loader.preload,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        backgroundThrottling: false, // keep the display accurate even when covered
      },
    });
    win.setMenuBarVisibility(false);
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', (e) => e.preventDefault());
    win.once('ready-to-show', () => {
      if (!win.isDestroyed()) win.showInactive();
    });
    win.webContents.on('render-process-gone', (_e, details) => {
      log('error', 'overlay renderer gone', details);
      setTimeout(() => {
        if (!win.isDestroyed()) win.destroy();
        for (const [id, w] of this.windows) if (w === win) this.windows.delete(id);
        this.sync();
      }, 1000);
    });
    win.on('unresponsive', () => log('warn', 'overlay unresponsive'));
    this.loader.load(win, 'countdown');
    return win;
  }

  private applySettings(win: BrowserWindow, display: Display, o: OverlaySettings): void {
    if (this.drag?.windowId === win.id) return; // do not fight the user's drag
    win.setBounds(boundsFor(o, display.workArea));
    if (o.alwaysOnTop) win.setAlwaysOnTop(true, 'screen-saver');
    else win.setAlwaysOnTop(false);
    win.setIgnoreMouseEvents(o.clickThrough, { forward: true });
    if (!win.isVisible() && !win.webContents.isLoading()) win.showInactive();
  }

  setVisible(visible: boolean): void {
    this.settings.update({ overlay: { visible } });
  }

  // ------------------------------------------------------------ dragging

  beginDrag(win: BrowserWindow, mode: 'move' | 'resize'): void {
    const o = this.settings.get().overlay;
    if (o.pinned || o.clickThrough || this.drag) return;
    const startCursor = screen.getCursorScreenPoint();
    const startBounds = win.getBounds();
    const timer = setInterval(() => this.dragTick(win), 16);
    // Safety net: never leave a drag running if the mouse-up is lost.
    const deadline = setTimeout(() => this.endDrag(), 15_000);
    this.drag = { mode, windowId: win.id, startCursor, startBounds, timer, deadline };
  }

  private dragTick(win: BrowserWindow): void {
    const d = this.drag;
    if (!d || win.isDestroyed()) return this.endDrag();
    const c = screen.getCursorScreenPoint();
    const dx = c.x - d.startCursor.x;
    const dy = c.y - d.startCursor.y;
    if (d.mode === 'move') {
      win.setBounds({ ...d.startBounds, x: d.startBounds.x + dx, y: d.startBounds.y + dy });
    } else {
      win.setBounds({
        x: d.startBounds.x,
        y: d.startBounds.y,
        width: Math.round(Math.min(OVERLAY_LIMITS.maxWidth, Math.max(OVERLAY_LIMITS.minWidth, d.startBounds.width + dx))),
        height: Math.round(Math.min(OVERLAY_LIMITS.maxHeight, Math.max(OVERLAY_LIMITS.minHeight, d.startBounds.height + dy))),
      });
    }
  }

  endDrag(): void {
    const d = this.drag;
    if (!d) return;
    clearInterval(d.timer);
    clearTimeout(d.deadline);
    this.drag = null;
    const win = BrowserWindow.fromId(d.windowId);
    if (!win || win.isDestroyed()) return;
    const bounds = win.getBounds();
    const display = screen.getDisplayMatching(bounds);
    const o = this.settings.get().overlay;
    const margins = marginsFor(o.anchor, bounds, display.workArea);
    this.settings.update({
      overlay: { ...margins, width: bounds.width, height: bounds.height, ...(o.allMonitors ? {} : { monitor: display.id }) },
    });
  }

  // --------------------------------------------------------------- menu

  showContextMenu(win: BrowserWindow): void {
    const s: Settings = this.settings.get();
    const o = s.overlay;
    const set = (overlay: object): void => void this.settings.update({ overlay });
    Menu.buildFromTemplate([
      { label: 'Open Thronebound', click: () => this.onOpenMain() },
      { type: 'separator' },
      { label: 'Pin (lock position and size)', type: 'checkbox', checked: o.pinned, click: (i) => set({ pinned: i.checked }) },
      { label: 'Always on top', type: 'checkbox', checked: o.alwaysOnTop, click: (i) => set({ alwaysOnTop: i.checked }) },
      { label: 'Let clicks pass through', type: 'checkbox', checked: o.clickThrough, click: (i) => set({ clickThrough: i.checked }) },
      {
        label: 'Format',
        submenu: (['blocks', 'inline', 'compact'] as const).map((layout) => ({
          label: { blocks: 'Blocks', inline: 'One line with labels', compact: 'Compact (379d 14h 31m 08s)' }[layout],
          type: 'radio' as const,
          checked: o.layout === layout,
          click: () => set({ layout }),
        })),
      },
      { type: 'separator' },
      { label: 'Hide countdown widget', click: () => this.setVisible(false) },
    ]).popup({ window: win });
  }

  windowFor(webContentsId: number): BrowserWindow | undefined {
    for (const w of this.windows.values()) if (!w.isDestroyed() && w.webContents.id === webContentsId) return w;
    return undefined;
  }

  allWindows(): BrowserWindow[] {
    return [...this.windows.values()].filter((w) => !w.isDestroyed());
  }

  dispose(): void {
    this.disposed = true;
    this.endDrag();
    for (const w of this.windows.values()) if (!w.isDestroyed()) w.destroy();
    this.windows.clear();
  }
}

export const preloadPath = (): string => path.join(__dirname, '..', 'preload', 'index.js');
