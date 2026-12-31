/**
 * Glow regression guard. Records the *computed* glow styles of the real overlay
 * for every urgency level and several settings combinations. The result is
 * compared with tests/fixtures/glow-fingerprint.json, which was captured from
 * the original Stage 1-2 build, so any accidental change to the protected glow
 * (appearance, intensity, colour, animation, pulse, reduced motion) is caught.
 */
import type { BrowserWindow } from 'electron';
import type { Runtime } from './runtime';

const DAY = 86_400_000;
const MIN = 60_000;

interface Case {
  name: string;
  /** ms until the target; negative = already reached. */
  remainingMs: number;
  overlay?: Record<string, unknown>;
  reducedMotion?: 'system' | 'on' | 'off';
}

export const GLOW_CASES: Case[] = [
  { name: 'calm', remainingMs: 30 * DAY },
  { name: 'week', remainingMs: 5 * DAY },
  { name: 'day', remainingMs: 10 * 60 * MIN },
  { name: 'hour', remainingMs: 40 * MIN },
  { name: 'critical', remainingMs: 5 * MIN },
  { name: 'expired', remainingMs: -5 * MIN },
  { name: 'hour-strong-blue-still', remainingMs: 40 * MIN, overlay: { glow: { intensity: 100, color: '#3366ff', animate: false } } },
  { name: 'day-off', remainingMs: 10 * 60 * MIN, overlay: { glow: { intensity: 0 } } },
  { name: 'critical-reduced-motion', remainingMs: 5 * MIN, reducedMotion: 'on' },
];

const READ = `(() => {
  const q = (s) => document.querySelector(s);
  const cs = (el, props) => el ? Object.fromEntries(props.map((p) => [p, getComputedStyle(el).getPropertyValue(p)])) : null;
  const frame = q('.frame');
  const vars = ['--rgb', '--alpha', '--blur', '--pulse-ms', '--pulse-low', '--opacity'];
  return {
    frameClass: frame ? [...frame.classList].filter((c) => c.startsWith('urgency-') || c === 'pulse').sort().join(' ') : null,
    frameVars: frame ? Object.fromEntries(vars.map((v) => [v, frame.style.getPropertyValue(v)])) : null,
    frame: cs(frame, ['opacity']),
    widget: cs(q('.widget'), ['border-top-color', 'border-top-width', 'box-shadow', 'border-radius']),
    glowLayer: cs(q('.glow-layer'), ['box-shadow', 'animation-name', 'animation-duration', 'animation-iteration-count', 'animation-timing-function', 'border-radius']),
    digits: cs(q('.digits'), ['text-shadow']),
    timesup: cs(q('.timesup-text'), ['text-shadow', 'color']),
  };
})()`;

export async function collectGlowFingerprint(win: BrowserWindow, rt: Runtime): Promise<Record<string, unknown>> {
  const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
  const primary = rt.service.list().find((c) => c.isPrimary)!;
  const out: Record<string, unknown> = {};
  for (const c of GLOW_CASES) {
    rt.db.prepare('UPDATE countdowns SET target_ts = ?, reached_at = NULL WHERE id = ?').run(Date.now() + c.remainingMs, primary.id);
    rt.settings.update({
      overlay: { layout: 'blocks', width: 360, height: 96, glow: { intensity: 60, animate: true, color: '#e0353f' }, ...c.overlay },
      app: { reducedMotion: c.reducedMotion ?? 'off' },
    });
    rt.clock.poke();
    await sleep(900);
    out[c.name] = await win.webContents.executeJavaScript(READ);
  }
  rt.settings.update({
    overlay: { glow: { intensity: 60, animate: true, color: '#e0353f' } },
    app: { reducedMotion: 'system' },
  });
  return out;
}
