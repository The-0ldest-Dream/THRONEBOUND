/**
 * Theme architecture.
 *
 * A theme is plain data: a complete colour palette (`tokens`) plus a few
 * style choices (`style`) that change the *character* of the interface, not
 * just its colours (corner radius, surface texture, edge treatment, heading
 * case). The renderer turns a theme into CSS variables; nothing else knows
 * about individual themes.
 *
 * Adding a theme = adding one object to THEMES (or passing extra definitions
 * to `resolveTheme`). `validateTheme` checks a definition is complete and
 * readable, so user-made custom themes can reuse the same path later.
 *
 * The desktop countdown's glow is NOT themed on purpose: it is a protected
 * feature with its own settings (src/core/urgency.ts + overlay.css).
 */

export const TOKEN_NAMES = [
  'bg', 'bgDeep', 'surface', 'surface2', 'surface3', 'line', 'lineStrong',
  'text', 'textMuted', 'textFaint',
  'accent', 'accentStrong', 'accentContrast', 'accentSoft',
  'danger', 'dangerSoft', 'success', 'warning', 'focus',
  'sidebar', 'sidebarText', 'shadow', 'input', 'selection',
] as const;
export type TokenName = (typeof TOKEN_NAMES)[number];

export type ThemeStyle = {
  /** Base corner radius in px. */
  radius: number;
  texture: 'none' | 'grain' | 'linen' | 'hatch';
  edge: 'hairline' | 'gilded' | 'double' | 'glass';
  headingCase: 'normal' | 'upper';
};

export interface ThemeDefinition {
  id: string;
  name: string;
  description: string;
  mode: 'dark' | 'light';
  tokens: Record<TokenName, string>;
  style: ThemeStyle;
}

/** Theme for fresh installations. Existing data keeps its look (see settings-store). */
export const DEFAULT_THEME_ID = 'crimson-oath';
/** What earlier versions showed when nothing had been chosen. */
export const PREVIOUS_DEFAULT_THEME_ID = 'obsidian-gilded';

type BuiltIn = Omit<ThemeDefinition, 'tokens'> & { tokens: Omit<Record<TokenName, string>, 'input' | 'selection'> };
const BUILT_IN: BuiltIn[] = [
  {
    id: 'obsidian-gilded',
    name: 'Obsidian & Gilded',
    description: 'Black glass with soft gold.',
    mode: 'dark',
    tokens: {
      bg: '#0c0a0f', bgDeep: '#070609', surface: '#15121a', surface2: '#1d1923', surface3: '#282330',
      line: '#2e2837', lineStrong: '#54442c',
      text: '#ece3d0', textMuted: '#aaa1aa', textFaint: '#7d7482',
      accent: '#c9a45c', accentStrong: '#e0be7a', accentContrast: '#17110a', accentSoft: 'rgba(201,164,92,0.14)',
      danger: '#e8606a', dangerSoft: 'rgba(232,96,106,0.14)', success: '#62bd8e', warning: '#dba945', focus: '#e3c27d',
      sidebar: '#100d14', sidebarText: '#bcb2b9', shadow: 'rgba(0,0,0,0.55)',
    },
    style: { radius: 8, texture: 'grain', edge: 'gilded', headingCase: 'normal' },
  },
  {
    id: 'crimson-oath',
    name: 'Crimson Oath',
    description: 'Deep charcoal, hard edges and a single crimson vow.',
    mode: 'dark',
    tokens: {
      bg: '#0f0e0f', bgDeep: '#090809', surface: '#181617', surface2: '#211e1f', surface3: '#2c2829',
      line: '#352f30', lineStrong: '#6a2c31',
      text: '#f0e8e5', textMuted: '#b3a8a6', textFaint: '#857a78',
      accent: '#d9535d', accentStrong: '#ee7881', accentContrast: '#1c0507', accentSoft: 'rgba(217,83,93,0.15)',
      danger: '#f0716f', dangerSoft: 'rgba(240,113,111,0.15)', success: '#6dbd8f', warning: '#e0a84a', focus: '#f08a92',
      sidebar: '#0a0909', sidebarText: '#b8adab', shadow: 'rgba(0,0,0,0.6)',
    },
    style: { radius: 3, texture: 'hatch', edge: 'hairline', headingCase: 'upper' },
  },
  {
    id: 'frostbound',
    name: 'Frostbound',
    description: 'Cold slate, silver text and icy blue. Clean and quiet.',
    mode: 'dark',
    tokens: {
      bg: '#0d131a', bgDeep: '#080c11', surface: '#141d27', surface2: '#1b2632', surface3: '#243242',
      line: '#2a394a', lineStrong: '#4d6680',
      text: '#e4ecf4', textMuted: '#a6b6c7', textFaint: '#7589a0',
      accent: '#8cc4ec', accentStrong: '#b5ddf8', accentContrast: '#07151f', accentSoft: 'rgba(140,196,236,0.13)',
      danger: '#f0838b', dangerSoft: 'rgba(240,131,139,0.14)', success: '#78c8a5', warning: '#e4c06a', focus: '#b5ddf8',
      sidebar: '#0a1016', sidebarText: '#aebccb', shadow: 'rgba(2,8,16,0.55)',
    },
    style: { radius: 12, texture: 'none', edge: 'glass', headingCase: 'normal' },
  },
  {
    id: 'arcane-violet',
    name: 'Arcane Violet',
    description: 'Deep plum with a muted, magical violet.',
    mode: 'dark',
    tokens: {
      bg: '#130d1a', bgDeep: '#0b0710', surface: '#1c1326', surface2: '#261a33', surface3: '#32233f',
      line: '#3b2a4d', lineStrong: '#6b4f8e',
      text: '#f0e7f7', textMuted: '#bcaccb', textFaint: '#8c7a9e',
      accent: '#b992ee', accentStrong: '#d3b5fc', accentContrast: '#170828', accentSoft: 'rgba(185,146,238,0.15)',
      danger: '#f47c97', dangerSoft: 'rgba(244,124,151,0.15)', success: '#77cfa6', warning: '#e2b45e', focus: '#d3b5fc',
      sidebar: '#0e0814', sidebarText: '#c0b0cf', shadow: 'rgba(6,0,12,0.6)',
    },
    style: { radius: 14, texture: 'grain', edge: 'double', headingCase: 'normal' },
  },
  {
    id: 'emerald-keep',
    name: 'Emerald Keep',
    description: 'Forest shadows and antique gold, like a castle at dusk.',
    mode: 'dark',
    tokens: {
      bg: '#0a130e', bgDeep: '#060c09', surface: '#111e17', surface2: '#182a20', surface3: '#213829',
      line: '#274333', lineStrong: '#6e6035',
      text: '#e7edda', textMuted: '#acbba3', textFaint: '#7d907b',
      accent: '#c9ad60', accentStrong: '#e0c77f', accentContrast: '#171308', accentSoft: 'rgba(201,173,96,0.14)',
      danger: '#e8796d', dangerSoft: 'rgba(232,121,109,0.14)', success: '#5cbd8c', warning: '#d9ab48', focus: '#e0c77f',
      sidebar: '#070f0b', sidebarText: '#b1c0a8', shadow: 'rgba(0,6,2,0.6)',
    },
    style: { radius: 6, texture: 'linen', edge: 'gilded', headingCase: 'upper' },
  },
  {
    id: 'ivory-parchment',
    name: 'Ivory Parchment',
    description: 'Warm parchment, ink-dark text and bronze. The light theme.',
    mode: 'light',
    tokens: {
      bg: '#f1e8d3', bgDeep: '#e6d9bd', surface: '#faf4e4', surface2: '#f1e7cf', surface3: '#e6dabd',
      line: '#d6c7a5', lineStrong: '#a98b58',
      text: '#2a2016', textMuted: '#5a4c36', textFaint: '#7a6a50',
      accent: '#855420', accentStrong: '#6b4015', accentContrast: '#fff8e6', accentSoft: 'rgba(133,84,32,0.12)',
      danger: '#a3252d', dangerSoft: 'rgba(163,37,45,0.1)', success: '#2c7449', warning: '#855c0a', focus: '#6b4015',
      sidebar: '#e8dbbf', sidebarText: '#46391f', shadow: 'rgba(80,56,20,0.22)',
    },
    style: { radius: 5, texture: 'linen', edge: 'double', headingCase: 'normal' },
  },
  {
    id: 'midnight-azure',
    name: 'Midnight Azure',
    description: 'Deep navy with refined, confident blue.',
    mode: 'dark',
    tokens: {
      bg: '#080d1c', bgDeep: '#050813', surface: '#0f1730', surface2: '#162142', surface3: '#1f2d57',
      line: '#253561', lineStrong: '#4264ad',
      text: '#e3eaf9', textMuted: '#a5b3d3', textFaint: '#7787b0',
      accent: '#6f9eff', accentStrong: '#9dbeff', accentContrast: '#06112a', accentSoft: 'rgba(111,158,255,0.14)',
      danger: '#f47f8f', dangerSoft: 'rgba(244,127,143,0.14)', success: '#70cfa7', warning: '#e3bd66', focus: '#9dbeff',
      sidebar: '#060a16', sidebarText: '#a9b7d6', shadow: 'rgba(0,2,14,0.6)',
    },
    style: { radius: 10, texture: 'none', edge: 'hairline', headingCase: 'normal' },
  },
];

export const THEMES: ThemeDefinition[] = BUILT_IN.map((t) => ({ ...t, tokens: { ...t.tokens, input: t.tokens.bg, selection: t.tokens.accentSoft } }));

// ------------------------------------------------------------------ custom themes

/** The colours the editor offers. `tokens` lists what each one writes. */
export const EDITABLE_COLOURS = [
  { key: 'bg', label: 'Main background', tokens: ['bg'] },
  { key: 'sidebar', label: 'Secondary background', tokens: ['sidebar', 'bgDeep'] },
  { key: 'surface', label: 'Cards and panels', tokens: ['surface'] },
  { key: 'accent', label: 'Primary accent', tokens: ['accent'] },
  { key: 'accentStrong', label: 'Secondary accent', tokens: ['accentStrong', 'focus'] },
  { key: 'text', label: 'Main text', tokens: ['text'] },
  { key: 'textMuted', label: 'Muted text', tokens: ['textMuted', 'textFaint', 'sidebarText'] },
  { key: 'lineStrong', label: 'Borders', tokens: ['lineStrong', 'line'] },
  { key: 'surface2', label: 'Buttons', tokens: ['surface2'] },
  { key: 'selection', label: 'Selection', tokens: ['selection', 'accentSoft'] },
  { key: 'surface3', label: 'Hover', tokens: ['surface3'] },
  { key: 'input', label: 'Input fields', tokens: ['input'] },
] as const;
export type ColourKey = (typeof EDITABLE_COLOURS)[number]['key'];
export const MAX_CUSTOM_THEMES = 30;

const HEX = /^#[0-9a-f]{6}$/i;
const COLOUR = /^(#[0-9a-f]{6}|rgba\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*(0|1|0?\.\d+)\s*\))$/i;

/** The #rrggbb shown in the editor for a token that may be stored as rgba(). */
export function toHex(colour: string): string {
  if (HEX.test(colour)) return colour.toLowerCase();
  const m = /(\d+)\D+(\d+)\D+(\d+)/.exec(colour);
  return m ? `#${[m[1], m[2], m[3]].map((n) => Math.min(255, Number(n)).toString(16).padStart(2, '0')).join('')}` : '#000000';
}

export function setColour(t: ThemeDefinition, key: ColourKey, hex: string): ThemeDefinition {
  if (!HEX.test(hex)) return t;
  const tokens = { ...t.tokens };
  for (const name of EDITABLE_COLOURS.find((c) => c.key === key)!.tokens) {
    tokens[name] = name === 'selection' || name === 'accentSoft' ? `rgba(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(',')},0.18)` : hex.toLowerCase();
  }
  // Text on accent buttons stays readable whatever accent is chosen.
  if (key === 'accent') tokens.accentContrast = contrastRatio(hex, '#000000') > contrastRatio(hex, '#ffffff') ? '#000000' : '#ffffff';
  return { ...t, tokens };
}

/**
 * Accept a theme from an imported file or from saved settings. Only known fields
 * survive and every colour must be a plain colour, so nothing else can reach the CSS.
 */
export function parseCustomTheme(raw: unknown): ThemeDefinition | null {
  const t = raw as Partial<ThemeDefinition> | null;
  if (!t || typeof t !== 'object' || typeof t.name !== 'string' || !t.name.trim() || typeof t.tokens !== 'object' || !t.tokens) return null;
  const tokens = {} as Record<TokenName, string>;
  for (const name of TOKEN_NAMES) {
    const v = (t.tokens as Record<string, unknown>)[name];
    if (typeof v !== 'string' || !COLOUR.test(v)) return null;
    tokens[name] = v;
  }
  const st = (t.style ?? {}) as Partial<ThemeStyle>;
  const pick = <T extends string>(v: unknown, all: readonly T[], d: T): T => (all.includes(v as T) ? (v as T) : d);
  return {
    id: typeof t.id === 'string' && /^custom-[a-z0-9-]{1,40}$/.test(t.id) ? t.id : `custom-${Math.random().toString(36).slice(2, 10)}`,
    name: t.name.trim().slice(0, 40),
    description: 'Custom theme',
    mode: t.mode === 'light' ? 'light' : 'dark',
    tokens,
    style: {
      radius: typeof st.radius === 'number' ? Math.min(20, Math.max(0, st.radius)) : 6,
      texture: pick(st.texture, ['none', 'grain', 'linen', 'hatch'], 'none'),
      edge: pick(st.edge, ['hairline', 'gilded', 'double', 'glass'], 'hairline'),
      headingCase: pick(st.headingCase, ['normal', 'upper'], 'normal'),
    },
  };
}

// ------------------------------------------------------------------ helpers

export function isThemeId(id: unknown, extra: ThemeDefinition[] = []): id is string {
  return typeof id === 'string' && [...THEMES, ...extra].some((t) => t.id === id);
}

/** Look up a theme; unknown ids fall back to the default so a bad setting can never break the UI. */
export function resolveTheme(id: string, extra: ThemeDefinition[] = []): ThemeDefinition {
  return [...THEMES, ...extra].find((t) => t.id === id) ?? THEMES.find((t) => t.id === DEFAULT_THEME_ID)!;
}

function channel(v: number): number {
  const c = v / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function parseColor(color: string): [number, number, number] | null {
  const hex = /^#([0-9a-f]{6})$/i.exec(color);
  if (hex) {
    const n = parseInt(hex[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  return null;
}

/** WCAG 2.x contrast ratio between two #rrggbb colours (1 to 21). */
export function contrastRatio(a: string, b: string): number {
  const ca = parseColor(a);
  const cb = parseColor(b);
  if (!ca || !cb) return 0;
  const lum = (c: [number, number, number]): number => 0.2126 * channel(c[0]) + 0.7152 * channel(c[1]) + 0.0722 * channel(c[2]);
  const [hi, lo] = [lum(ca), lum(cb)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** The pairs that must stay readable, with the minimum contrast each needs. */
export const READABILITY_RULES: Array<{ fg: TokenName; bg: TokenName; min: number; why: string }> = [
  { fg: 'text', bg: 'bg', min: 7, why: 'body text on the page' },
  { fg: 'text', bg: 'surface', min: 7, why: 'body text on cards' },
  { fg: 'text', bg: 'surface2', min: 4.5, why: 'text on raised surfaces' },
  { fg: 'text', bg: 'surface3', min: 4.5, why: 'text on hovered/selected rows' },
  { fg: 'textMuted', bg: 'bg', min: 4.5, why: 'secondary text on the page' },
  { fg: 'textMuted', bg: 'surface', min: 4.5, why: 'secondary text on cards' },
  { fg: 'textMuted', bg: 'surface2', min: 4.5, why: 'secondary text on raised surfaces' },
  { fg: 'textFaint', bg: 'surface', min: 3, why: 'hints and placeholders' },
  { fg: 'accent', bg: 'surface', min: 4.5, why: 'accent text and links on cards' },
  { fg: 'accent', bg: 'bg', min: 4.5, why: 'accent text on the page' },
  { fg: 'accentContrast', bg: 'accent', min: 4.5, why: 'text on accent buttons' },
  { fg: 'danger', bg: 'surface', min: 4.5, why: 'error text on cards' },
  { fg: 'success', bg: 'surface', min: 4.5, why: 'success text on cards' },
  { fg: 'warning', bg: 'surface', min: 4.5, why: 'warning text on cards' },
  { fg: 'sidebarText', bg: 'sidebar', min: 4.5, why: 'navigation labels' },
  { fg: 'accent', bg: 'sidebar', min: 4.5, why: 'active navigation item' },
  { fg: 'focus', bg: 'bg', min: 3, why: 'keyboard focus ring' },
];

/** Returns a list of problems; empty means the theme is complete and readable. */
export function validateTheme(t: ThemeDefinition): string[] {
  const problems: string[] = [];
  if (!/^[a-z0-9-]+$/.test(t.id)) problems.push('id must be lowercase letters, digits and dashes');
  if (!t.name.trim()) problems.push('name is required');
  for (const name of TOKEN_NAMES) {
    if (typeof t.tokens[name] !== 'string' || !t.tokens[name]) problems.push(`missing token ${name}`);
  }
  if (problems.length) return problems;
  for (const r of READABILITY_RULES) {
    const ratio = contrastRatio(t.tokens[r.fg], t.tokens[r.bg]);
    if (ratio < r.min) problems.push(`${r.fg} on ${r.bg} is ${ratio.toFixed(2)}:1, needs ${r.min}:1 (${r.why})`);
  }
  return problems;
}

/** Every token as a CSS custom property map, e.g. { '--bg': '#0c0a0f' }. */
export function themeCssVars(t: ThemeDefinition): Record<string, string> {
  const kebab = (s: string): string => s.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);
  const vars: Record<string, string> = {};
  for (const name of TOKEN_NAMES) vars[`--${kebab(name)}`] = t.tokens[name];
  vars['--radius'] = `${t.style.radius}px`;
  vars['--radius-lg'] = `${Math.round(t.style.radius * 1.5)}px`;
  vars['--radius-sm'] = `${Math.max(2, Math.round(t.style.radius * 0.6))}px`;
  return vars;
}
