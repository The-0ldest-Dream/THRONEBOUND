import { describe, expect, it } from 'vitest';
import { DEFAULT_THEME_ID, THEMES, TOKEN_NAMES, contrastRatio, isThemeId, resolveTheme, themeCssVars, validateTheme } from '../src/core/themes';

describe('themes', () => {
  it('ships the seven required themes with unique ids', () => {
    expect(THEMES.map((t) => t.name)).toEqual([
      'Obsidian & Gilded', 'Crimson Oath', 'Frostbound', 'Arcane Violet', 'Emerald Keep', 'Ivory Parchment', 'Midnight Azure',
    ]);
    expect(new Set(THEMES.map((t) => t.id)).size).toBe(7);
    expect(DEFAULT_THEME_ID).toBe('crimson-oath');
  });

  for (const t of THEMES) {
    it(`${t.name}: complete palette and readable contrast`, () => {
      expect(Object.keys(t.tokens).sort()).toEqual([...TOKEN_NAMES].sort());
      expect(validateTheme(t)).toEqual([]);
    });
  }

  it('themes differ in character, not just hue: no two share the same style combination', () => {
    const combos = THEMES.map((t) => JSON.stringify(t.style));
    expect(new Set(combos).size).toBe(THEMES.length);
    // and their backgrounds are all clearly different colours
    for (let i = 0; i < THEMES.length; i++) {
      for (let j = i + 1; j < THEMES.length; j++) {
        const a = THEMES[i].tokens.surface;
        const b = THEMES[j].tokens.surface;
        expect(a).not.toBe(b);
      }
    }
  });

  it('only one theme is light, and it is the parchment one', () => {
    expect(THEMES.filter((t) => t.mode === 'light').map((t) => t.id)).toEqual(['ivory-parchment']);
  });

  it('falls back to the default theme for unknown ids and accepts extra (custom) themes', () => {
    expect(resolveTheme('nope').id).toBe(DEFAULT_THEME_ID);
    const custom = { ...THEMES[2], id: 'my-theme', name: 'Mine' };
    expect(isThemeId('my-theme')).toBe(false);
    expect(isThemeId('my-theme', [custom])).toBe(true);
    expect(resolveTheme('my-theme', [custom]).name).toBe('Mine');
  });

  it('validateTheme rejects incomplete or unreadable definitions', () => {
    const broken = { ...THEMES[0], tokens: { ...THEMES[0].tokens, text: '#222222' } };
    expect(validateTheme(broken).join()).toMatch(/text on bg/);
    const missing = { ...THEMES[0], tokens: { ...THEMES[0].tokens, accent: '' } };
    expect(validateTheme(missing).join()).toMatch(/missing token accent/);
  });

  it('exports css variables for every token', () => {
    const vars = themeCssVars(THEMES[0]);
    expect(vars['--bg']).toBe(THEMES[0].tokens.bg);
    expect(vars['--accent-contrast']).toBe(THEMES[0].tokens.accentContrast);
    expect(vars['--radius']).toBe('8px');
  });

  it('contrast maths matches known values', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 0);
    expect(contrastRatio('#777777', '#777777')).toBeCloseTo(1, 5);
  });
});
