import type { CountdownLayout } from './types';
import type { DateFormat, TimeFormat } from './datetime';
import { DAY, HOUR, MINUTE } from './types';
import { DEFAULT_THEME_ID, MAX_CUSTOM_THEMES, isThemeId, parseCustomTheme, type ThemeDefinition } from './themes';
import { DEFAULT_SKIN_ID, isSkinId } from './skins';

export type Anchor = 'top-right' | 'top-left' | 'bottom-right' | 'bottom-left';

export interface OverlaySettings {
  visible: boolean;
  alwaysOnTop: boolean;
  /** Pinned = position and size locked. */
  pinned: boolean;
  /** Mouse clicks pass through to the window underneath. */
  clickThrough: boolean;
  anchor: Anchor;
  marginX: number;
  marginY: number;
  width: number;
  height: number;
  /** Whole-widget opacity, glow included. (Original setting, default unchanged.) */
  opacity: number;
  /** Opacity of the dark panel behind the text only; text and glow stay fully visible. 1 = original look. */
  panelOpacity: number;
  /** Show "until DD/MM/YYYY HH:mm" under the time. */
  showTargetDate: boolean;
  /** 'primary' or a display id. */
  monitor: 'primary' | number;
  allMonitors: boolean;
  layout: CountdownLayout;
  showTitle: boolean;
  trimZeroUnits: boolean;
  glow: { intensity: number; animate: boolean; color: string };
}

export type ConsequenceMode = 'visual' | 'normal' | 'strict';

export interface AppSettings {
  startWithWindows: boolean;
  minimizeToTray: boolean;
  /** Start in the tray without opening the main window. */
  startHidden: boolean;
  themeId: string;
  customThemes: ThemeDefinition[];
  /** Off = a plain productivity app. Nothing is deleted or reset. */
  gameMode: boolean;
  /** Effort points from the start of the road to the throne. */
  journeyLength: number;
  dateFormat: DateFormat;
  timeFormat: TimeFormat;
  /** Imported image shown instead of the drawn character / behind it. Null = none. */
  characterAssetId: string | null;
  backdropAssetId: string | null;
  /** Which character skin is shown on the Home page. */
  characterSkinId: string;
  /** Global character-consequence switch and the defaults offered when a task enables consequences. */
  consequences: { enabled: boolean; defaultMode: ConsequenceMode; defaultGraceMs: number };
  reducedMotion: 'system' | 'on' | 'off';
  notifications: { enabled: boolean; defaultThresholdsMs: number[] };
}

export interface Settings {
  overlay: OverlaySettings;
  app: AppSettings;
}

export const DEFAULT_SETTINGS: Settings = {
  overlay: {
    visible: true,
    alwaysOnTop: true,
    pinned: false,
    clickThrough: false,
    anchor: 'top-right',
    marginX: 24,
    marginY: 24,
    width: 360,
    height: 128,
    opacity: 0.92,
    panelOpacity: 1,
    showTargetDate: true,
    monitor: 'primary',
    allMonitors: false,
    layout: 'blocks',
    showTitle: true,
    trimZeroUnits: false,
    glow: { intensity: 60, animate: true, color: '#e0353f' },
  },
  app: {
    startWithWindows: false,
    minimizeToTray: true,
    startHidden: false,
    themeId: DEFAULT_THEME_ID,
    customThemes: [],
    gameMode: true,
    journeyLength: 40,
    characterSkinId: DEFAULT_SKIN_ID,
    dateFormat: 'system',
    timeFormat: 'system',
    characterAssetId: null,
    backdropAssetId: null,
    consequences: { enabled: true, defaultMode: 'normal', defaultGraceMs: 0 },
    reducedMotion: 'system',
    notifications: { enabled: true, defaultThresholdsMs: [7 * DAY, DAY, HOUR, 10 * MINUTE] },
  },
};

export const OVERLAY_LIMITS = { minWidth: 120, maxWidth: 1400, minHeight: 28, maxHeight: 500 };

const clamp = (v: unknown, min: number, max: number, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
const bool = (v: unknown, fallback: boolean): boolean => (typeof v === 'boolean' ? v : fallback);
const oneOf = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T =>
  allowed.includes(v as T) ? (v as T) : fallback;

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' ? (v as Obj) : {});

/** Turn untrusted/partial input into a complete, valid Settings object. */
export function sanitizeSettings(input: unknown, base: Settings = DEFAULT_SETTINGS): Settings {
  const root = obj(input);
  const o = obj(root.overlay);
  const g = obj(o.glow);
  const a = obj(root.app);
  const n = obj(a.notifications);
  const cons = obj(a.consequences);
  const custom = Array.isArray(a.customThemes) ? a.customThemes.map(parseCustomTheme).filter((t): t is ThemeDefinition => t !== null).slice(0, MAX_CUSTOM_THEMES) : base.app.customThemes;
  const bo = base.overlay;
  const ba = base.app;
  const thresholds = Array.isArray(n.defaultThresholdsMs)
    ? [...new Set(n.defaultThresholdsMs.filter((x): x is number => typeof x === 'number' && x >= 1000 && x <= 3650 * DAY))]
        .sort((x, y) => y - x)
        .slice(0, 12)
    : ba.notifications.defaultThresholdsMs;
  return {
    overlay: {
      visible: bool(o.visible, bo.visible),
      alwaysOnTop: bool(o.alwaysOnTop, bo.alwaysOnTop),
      pinned: bool(o.pinned, bo.pinned),
      clickThrough: bool(o.clickThrough, bo.clickThrough),
      anchor: oneOf(o.anchor, ['top-right', 'top-left', 'bottom-right', 'bottom-left'] as const, bo.anchor),
      marginX: Math.round(clamp(o.marginX, 0, 5000, bo.marginX)),
      marginY: Math.round(clamp(o.marginY, 0, 5000, bo.marginY)),
      width: Math.round(clamp(o.width, OVERLAY_LIMITS.minWidth, OVERLAY_LIMITS.maxWidth, bo.width)),
      height: Math.round(clamp(o.height, OVERLAY_LIMITS.minHeight, OVERLAY_LIMITS.maxHeight, bo.height)),
      opacity: clamp(o.opacity, 0.2, 1, bo.opacity),
      panelOpacity: clamp(o.panelOpacity, 0.1, 1, bo.panelOpacity),
      showTargetDate: bool(o.showTargetDate, bo.showTargetDate),
      monitor:
        o.monitor === 'primary' ? 'primary' : typeof o.monitor === 'number' && Number.isInteger(o.monitor) ? o.monitor : bo.monitor,
      allMonitors: bool(o.allMonitors, bo.allMonitors),
      layout: oneOf(o.layout, ['blocks', 'inline', 'compact'] as const, bo.layout),
      showTitle: bool(o.showTitle, bo.showTitle),
      trimZeroUnits: bool(o.trimZeroUnits, bo.trimZeroUnits),
      glow: {
        intensity: Math.round(clamp(g.intensity, 0, 100, bo.glow.intensity)),
        animate: bool(g.animate, bo.glow.animate),
        color: typeof g.color === 'string' && /^#[0-9a-f]{6}$/i.test(g.color) ? g.color.toLowerCase() : bo.glow.color,
      },
    },
    app: {
      startWithWindows: bool(a.startWithWindows, ba.startWithWindows),
      minimizeToTray: bool(a.minimizeToTray, ba.minimizeToTray),
      startHidden: bool(a.startHidden, ba.startHidden),
      // Older saves stored 'dark' | 'light'; map them onto the matching theme.
      themeId: isThemeId(a.themeId, custom) ? a.themeId : a.themeId === undefined && a.theme === 'light' ? 'ivory-parchment' : isThemeId(ba.themeId, custom) ? ba.themeId : DEFAULT_THEME_ID,
      customThemes: custom,
      gameMode: bool(a.gameMode, ba.gameMode),
      journeyLength: [20, 40, 80, 160].includes(a.journeyLength as number) ? (a.journeyLength as number) : ba.journeyLength,
      dateFormat: oneOf(a.dateFormat, ['system', 'dmy', 'mdy', 'ymd'] as const, ba.dateFormat),
      timeFormat: oneOf(a.timeFormat, ['system', '12', '24'] as const, ba.timeFormat),
      characterAssetId: a.characterAssetId === null || typeof a.characterAssetId === 'string' ? a.characterAssetId : ba.characterAssetId,
      backdropAssetId: a.backdropAssetId === null || typeof a.backdropAssetId === 'string' ? a.backdropAssetId : ba.backdropAssetId,
      characterSkinId: isSkinId(a.characterSkinId) ? a.characterSkinId : ba.characterSkinId,
      consequences: {
        enabled: bool(cons.enabled, ba.consequences.enabled),
        defaultMode: oneOf(cons.defaultMode, ['visual', 'normal', 'strict'] as const, ba.consequences.defaultMode),
        defaultGraceMs: Math.round(clamp(cons.defaultGraceMs, 0, 7 * DAY, ba.consequences.defaultGraceMs)),
      },
      reducedMotion: oneOf(a.reducedMotion, ['system', 'on', 'off'] as const, ba.reducedMotion),
      notifications: { enabled: bool(n.enabled, ba.notifications.enabled), defaultThresholdsMs: thresholds },
    },
  };
}

type DeepPartial<T> = { [K in keyof T]?: T[K] extends object ? DeepPartial<T[K]> : T[K] };
export type SettingsPatch = DeepPartial<Settings>;

/** Apply a partial patch on top of current settings, then validate everything. */
export function applySettingsPatch(current: Settings, patch: unknown): Settings {
  const p = obj(patch);
  const merged = {
    overlay: { ...current.overlay, ...obj(p.overlay), glow: { ...current.overlay.glow, ...obj(obj(p.overlay).glow) } },
    app: {
      ...current.app,
      ...obj(p.app),
      notifications: { ...current.app.notifications, ...obj(obj(p.app).notifications) },
      consequences: { ...current.app.consequences, ...obj(obj(p.app).consequences) },
    },
  };
  return sanitizeSettings(merged, current);
}
