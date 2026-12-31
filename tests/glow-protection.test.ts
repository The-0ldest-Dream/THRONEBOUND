/**
 * The countdown glow is a protected feature (see README "Protected glow").
 * These tests fail if the glow algorithm, its default settings or its CSS change.
 * They pin the ORIGINAL Stage 1-2 behaviour. To change the glow on purpose,
 * update tests/fixtures/glow-baseline.json in the same commit and say why.
 */
import { describe, expect, it } from 'vitest';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { glowFor, urgencyFor } from '../src/core/urgency';
import { DEFAULT_SETTINGS } from '../src/core/settings';
import { DAY, HOUR, MINUTE } from '../src/core/types';
import baseline from './fixtures/glow-baseline.json';

const sha = (s: string): string => crypto.createHash('sha256').update(s.replace(/\s+/g, ' ').trim()).digest('hex');

/** The CSS rules that make up the glow, pulled out by selector. */
export function glowCss(css: string): string {
  const selectors = [/\.widget\s*\{[^}]*\}/, /\.frame\.urgency-none \.widget\s*\{[^}]*\}/, /\.glow-layer\s*\{[^}]*\}/, /\.pulse \.glow-layer\s*\{[^}]*\}/, /@keyframes pulse\s*\{[^]*?\}\s*\}/, /html\[data-reduce-motion='true'\] \.glow-layer\s*\{[^}]*\}/];
  return selectors
    .map((re) => {
      const m = re.exec(css);
      if (!m) throw new Error(`glow rule missing: ${re}`);
      let rule = m[0];
      // Layout/background properties of .widget are not part of the glow; only the glow declarations are protected.
      if (re.source.startsWith('\\.widget')) {
        rule = rule
          .split(';')
          .filter((d) => /border:|box-shadow:/.test(d))
          .join(';');
      }
      return rule;
    })
    .join('\n');
}

describe('protected glow', () => {
  it('urgency thresholds are unchanged', () => {
    expect(urgencyFor(8 * DAY, false)).toBe('calm');
    expect(urgencyFor(7 * DAY, false)).toBe('week');
    expect(urgencyFor(DAY, false)).toBe('day');
    expect(urgencyFor(HOUR, false)).toBe('hour');
    expect(urgencyFor(10 * MINUTE, false)).toBe('critical');
    expect(urgencyFor(0, true)).toBe('expired');
  });

  it('glowFor returns exactly the original values for every level and settings combination', () => {
    const settings = [
      DEFAULT_SETTINGS.overlay.glow,
      { intensity: 100, animate: true, color: '#3366ff' },
      { intensity: 0, animate: true, color: '#e0353f' },
      { intensity: 35, animate: false, color: '#e0353f' },
    ];
    const got = settings.map((s) => (['calm', 'week', 'day', 'hour', 'critical', 'expired'] as const).map((l) => glowFor(l, s)));
    expect(got).toEqual(baseline.glowFor);
  });

  it('the original default glow settings are unchanged', () => {
    expect(DEFAULT_SETTINGS.overlay.glow).toEqual({ intensity: 60, animate: true, color: '#e0353f' });
    expect(DEFAULT_SETTINGS.overlay.opacity).toBe(0.92);
  });

  it('urgency.ts (the glow algorithm) is byte-for-byte the original', () => {
    expect(sha(fs.readFileSync('src/core/urgency.ts', 'utf8'))).toBe(baseline.urgencyTsSha256);
  });

  it('the glow CSS rules are unchanged', () => {
    expect(sha(glowCss(fs.readFileSync('src/renderer/countdown/overlay.css', 'utf8')))).toBe(baseline.glowCssSha256);
  });
});
