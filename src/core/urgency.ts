import { DAY, HOUR, MINUTE, WEEK, type UrgencyLevel } from './types';

/** Map time remaining to an urgency level. Boundaries are inclusive on the urgent side. */
export function urgencyFor(totalMs: number, reached: boolean): UrgencyLevel {
  if (reached) return 'expired';
  if (totalMs <= 10 * MINUTE) return 'critical';
  if (totalMs <= HOUR) return 'hour';
  if (totalMs <= DAY) return 'day';
  if (totalMs <= WEEK) return 'week';
  return 'calm';
}

export interface GlowSettings {
  /** 0 (off) to 100 (strongest). 60 is the designed default. */
  intensity: number;
  animate: boolean;
  /** #rrggbb */
  color: string;
}

export interface GlowStyle {
  rgb: string; // "r, g, b"
  alpha: number;
  blurPx: number;
  pulse: boolean;
  pulsePeriodMs: number;
  /** How far the glow alpha dips on each pulse, 0..1 of alpha. */
  pulseDepth: number;
}

const BASE: Record<UrgencyLevel, { alpha: number; blur: number; period: number; depth: number }> = {
  calm: { alpha: 0.1, blur: 6, period: 0, depth: 0 },
  week: { alpha: 0.22, blur: 10, period: 0, depth: 0 },
  day: { alpha: 0.42, blur: 16, period: 0, depth: 0 },
  hour: { alpha: 0.58, blur: 20, period: 3600, depth: 0.35 },
  critical: { alpha: 0.75, blur: 26, period: 2000, depth: 0.45 },
  // "Time's up" is a steady glow: no flashing.
  expired: { alpha: 0.8, blur: 22, period: 0, depth: 0 },
};

export function hexToRgb(hex: string): [number, number, number] {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) return [224, 53, 63];
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function glowFor(level: UrgencyLevel, s: GlowSettings): GlowStyle {
  const base = BASE[level];
  const scale = Math.max(0, Math.min(100, s.intensity)) / 60;
  const alpha = Math.min(1, base.alpha * scale);
  const [r, g, b] = hexToRgb(s.color);
  const pulse = s.animate && base.period > 0 && alpha > 0;
  return {
    rgb: `${r}, ${g}, ${b}`,
    alpha: Number(alpha.toFixed(3)),
    blurPx: Math.round(base.blur * Math.min(1.5, Math.max(0.4, scale))),
    pulse,
    pulsePeriodMs: base.period,
    pulseDepth: pulse ? base.depth : 0,
  };
}
