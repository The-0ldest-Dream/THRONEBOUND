import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { boundsFor, marginsFor } from '../src/core/overlay-geometry';
import { DEFAULT_SETTINGS, OVERLAY_LIMITS, applySettingsPatch, sanitizeSettings } from '../src/core/settings';
import { DEFAULT_THEME_ID, THEMES } from '../src/core/themes';
import { DEFAULT_SKIN_ID, SKINS } from '../src/core/skins';

const o = DEFAULT_SETTINGS.overlay;
const primary = { x: 0, y: 0, width: 1920, height: 1040 }; // work area (taskbar excluded)

describe('widget positioning and resizing (pure geometry)', () => {
  it('top-right is the default: right edge and top edge inset by the margins', () => {
    expect(boundsFor(o, primary)).toEqual({ x: 1920 - o.width - o.marginX, y: o.marginY, width: o.width, height: o.height });
  });

  it('every corner anchors correctly', () => {
    const b = (anchor: typeof o.anchor) => boundsFor({ ...o, anchor, width: 300, height: 100, marginX: 10, marginY: 20 }, primary);
    expect(b('top-left')).toEqual({ x: 10, y: 20, width: 300, height: 100 });
    expect(b('top-right')).toEqual({ x: 1610, y: 20, width: 300, height: 100 });
    expect(b('bottom-left')).toEqual({ x: 10, y: 920, width: 300, height: 100 });
    expect(b('bottom-right')).toEqual({ x: 1610, y: 920, width: 300, height: 100 });
  });

  it('works on a second monitor to the right, to the left (negative coordinates) and above', () => {
    const right = { x: 1920, y: 0, width: 2560, height: 1400 };
    const left = { x: -1280, y: 100, width: 1280, height: 984 };
    const above = { x: 0, y: -1080, width: 1920, height: 1040 };
    expect(boundsFor(o, right).x).toBe(1920 + 2560 - o.width - o.marginX);
    expect(boundsFor(o, left)).toMatchObject({ x: -o.width - o.marginX, y: 100 + o.marginY });
    expect(boundsFor(o, above).y).toBe(-1080 + o.marginY);
  });

  it('a window never becomes larger than the work area', () => {
    const tiny = { x: 0, y: 0, width: 300, height: 90 };
    expect(boundsFor({ ...o, width: 800, height: 400 }, tiny)).toMatchObject({ width: 300, height: 90 });
  });

  it('marginsFor is the exact inverse of boundsFor for every anchor, so a dragged position is restored precisely', () => {
    for (const anchor of ['top-right', 'top-left', 'bottom-right', 'bottom-left'] as const) {
      for (const wa of [primary, { x: 1920, y: 0, width: 2560, height: 1400 }, { x: -1280, y: 100, width: 1280, height: 984 }]) {
        const s = { ...o, anchor, marginX: 37, marginY: 53, width: 411, height: 133 };
        const b = boundsFor(s, wa);
        expect(marginsFor(anchor, b, wa)).toEqual({ marginX: 37, marginY: 53 });
      }
    }
  });

  it('a window dragged partly off-screen is stored with margins of at least 0, never negative', () => {
    expect(marginsFor('top-right', { x: 1900, y: -30, width: 300, height: 100 }, primary)).toEqual({ marginX: 0, marginY: 0 });
  });

  it('settings reject sizes outside the allowed range (resizing limits)', () => {
    const s = sanitizeSettings({ overlay: { width: 5, height: 9000 } });
    expect(s.overlay.width).toBe(OVERLAY_LIMITS.minWidth);
    expect(s.overlay.height).toBe(OVERLAY_LIMITS.maxHeight);
  });
});

describe('settings added in this release', () => {
  it('have safe defaults; the original glow defaults are untouched', () => {
    expect(DEFAULT_SETTINGS.app.themeId).toBe(DEFAULT_THEME_ID);
    expect(DEFAULT_SETTINGS.overlay.panelOpacity).toBe(1);
    expect(DEFAULT_SETTINGS.overlay.showTargetDate).toBe(true);
    expect(DEFAULT_SETTINGS.app.startHidden).toBe(false);
    expect(DEFAULT_SETTINGS.app.consequences).toEqual({ enabled: true, defaultMode: 'normal', defaultGraceMs: 0 });
    expect(DEFAULT_SETTINGS.overlay.glow).toEqual({ intensity: 60, animate: true, color: '#e0353f' });
  });

  it('settings saved by the previous version load correctly (light theme maps to Ivory Parchment, dark to the default)', () => {
    expect(sanitizeSettings({ app: { theme: 'light' }, overlay: { width: 500 } }).app.themeId).toBe('ivory-parchment');
    expect(sanitizeSettings({ app: { theme: 'dark' } }).app.themeId).toBe(DEFAULT_THEME_ID);
    expect(sanitizeSettings({ app: { theme: 'light' }, overlay: { width: 500 } }).overlay.width).toBe(500);
  });

  it('every theme id is accepted, unknown ids are ignored, and a theme change never alters overlay settings', () => {
    for (const t of THEMES) expect(applySettingsPatch(DEFAULT_SETTINGS, { app: { themeId: t.id } }).app.themeId).toBe(t.id);
    expect(applySettingsPatch(DEFAULT_SETTINGS, { app: { themeId: 'nonsense' } }).app.themeId).toBe(DEFAULT_THEME_ID);
    const customised = applySettingsPatch(DEFAULT_SETTINGS, { overlay: { glow: { intensity: 80, color: '#3366ff', animate: false }, opacity: 0.5, panelOpacity: 0.4 } });
    const themed = applySettingsPatch(customised, { app: { themeId: 'frostbound' } });
    expect(themed.overlay).toEqual(customised.overlay);
  });

  it('consequence defaults are validated', () => {
    const s = applySettingsPatch(DEFAULT_SETTINGS, { app: { consequences: { defaultMode: 'brutal', defaultGraceMs: -1, enabled: 'yes' } } });
    expect(s.app.consequences).toEqual({ enabled: true, defaultMode: 'normal', defaultGraceMs: 0 });
    expect(applySettingsPatch(DEFAULT_SETTINGS, { app: { consequences: { enabled: false, defaultMode: 'strict', defaultGraceMs: 900000 } } }).app.consequences).toEqual({ enabled: false, defaultMode: 'strict', defaultGraceMs: 900000 });
  });
});

describe('architecture', () => {
  const walk = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));

  it('core logic never imports Electron, the main process, the renderer or the game/UI layer', () => {
    for (const file of walk('src/core').filter((f) => f.endsWith('.ts'))) {
      const imports = [...fs.readFileSync(file, 'utf8').matchAll(/from '([^']+)'/g)].map((m) => m[1]);
      for (const i of imports) {
        expect(i, `${file} imports ${i}`).not.toMatch(/^(electron|node:|\.\.\/main|\.\.\/renderer|\.\.\/preload)/);
      }
    }
  });

  it('the deadline engine and the countdown code do not know about tasks or consequences', () => {
    for (const file of ['deadline-engine.ts', 'countdown-service.ts', 'urgency.ts', 'clock.ts']) {
      const src = fs.readFileSync(path.join('src/core', file), 'utf8');
      expect(src, file).not.toMatch(/task-|consequence|checkpoint/i);
    }
  });
});

describe('character skins', () => {
  it('ship six complete skins with unique ids; every skin id is accepted, unknown ones fall back', () => {
    expect(SKINS).toHaveLength(6);
    expect(new Set(SKINS.map((k) => k.id)).size).toBe(6);
    for (const k of SKINS) {
      expect(Object.values(k.palette).every((c) => /^#[0-9a-f]{6}$/i.test(c)), k.id).toBe(true);
      expect(applySettingsPatch(DEFAULT_SETTINGS, { app: { characterSkinId: k.id } }).app.characterSkinId).toBe(k.id);
    }
    expect(applySettingsPatch(DEFAULT_SETTINGS, { app: { characterSkinId: 'nope' } }).app.characterSkinId).toBe(DEFAULT_SKIN_ID);
    expect(sanitizeSettings({ app: {} }).app.characterSkinId).toBe(DEFAULT_SKIN_ID);
  });
  it('choosing a skin does not change overlay settings', () => {
    const changed = applySettingsPatch(DEFAULT_SETTINGS, { app: { characterSkinId: 'frost-warden' } });
    expect(changed.overlay).toEqual(DEFAULT_SETTINGS.overlay);
  });
});
