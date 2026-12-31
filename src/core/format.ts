import type { Remaining } from './types';
import { DAY, HOUR, MINUTE, SECOND, WEEK } from './types';

export const pad2 = (n: number): string => String(n).padStart(2, '0');

export interface Segment {
  key: 'days' | 'hours' | 'minutes' | 'seconds';
  value: string;
  label: string;
}

const LABELS: Record<Segment['key'], [string, string]> = {
  days: ['DAY', 'DAYS'],
  hours: ['HOUR', 'HOURS'],
  minutes: ['MINUTE', 'MINUTES'],
  seconds: ['SECOND', 'SECONDS'],
};

export function segmentsFor(r: Remaining): Segment[] {
  const raw: Array<[Segment['key'], number]> = [
    ['days', r.days],
    ['hours', r.hours],
    ['minutes', r.minutes],
    ['seconds', r.seconds],
  ];
  return raw.map(([key, n]) => ({
    key,
    value: key === 'days' ? String(n) : pad2(n),
    label: LABELS[key][n === 1 ? 0 : 1],
  }));
}

/** `379 DAYS : 14 HOURS : 31 MINUTES : 08 SECONDS` */
export function formatInline(r: Remaining): string {
  return segmentsFor(r)
    .map((s) => `${s.value} ${s.label}`)
    .join(' : ');
}

/** `379d 14h 31m 08s`. With `trim`, leading zero units are dropped (seconds always stay). */
export function formatCompact(r: Remaining, trim = false): string {
  const parts: Array<[string, string]> = [
    ['d', String(r.days)],
    ['h', pad2(r.hours)],
    ['m', pad2(r.minutes)],
    ['s', pad2(r.seconds)],
  ];
  let start = 0;
  if (trim) {
    const nums = [r.days, r.hours, r.minutes];
    while (start < 3 && nums[start] === 0) start++;
  }
  return parts
    .slice(start)
    .map(([unit, value]) => `${value}${unit}`)
    .join(' ');
}

/** Compact "how long ago" for an overdue countdown, e.g. `3h 12m`. */
export function formatOverdue(overdueMs: number): string {
  const total = Math.floor(overdueMs / SECOND);
  const d = Math.floor(total / 86400);
  const h = Math.floor((total % 86400) / 3600);
  const m = Math.floor((total % 3600) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m`;
  return 'just now';
}

const UNIT_MS: Record<string, number> = { w: WEEK, d: DAY, h: HOUR, m: MINUTE, s: SECOND };

/** Parse "2d 3h 30m", "90m", "1w" ... Returns null if any part is unreadable. */
export function parseDurationMs(text: string): number | null {
  const src = text.trim().toLowerCase();
  if (!src) return null;
  const re = /(\d+(?:\.\d+)?)\s*([wdhms])\s*/gy;
  let total = 0;
  let consumed = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src)) !== null) {
    total += Number(m[1]) * UNIT_MS[m[2]];
    consumed = re.lastIndex;
    if (consumed >= src.length) break;
  }
  if (consumed !== src.length) return null;
  return Math.round(total);
}

/** Parse "7d, 1d, 2h30m, 10m" into sorted unique millisecond values. Null on any bad item. */
export function parseDurationList(text: string): number[] | null {
  const items = text
    .split(/[,;\n]/)
    .map((s) => s.trim())
    .filter(Boolean);
  const out = new Set<number>();
  for (const item of items) {
    const ms = parseDurationMs(item);
    if (ms === null || ms <= 0) return null;
    out.add(ms);
  }
  return [...out].sort((a, b) => b - a);
}

/** 604800000 -> "7d", 5400000 -> "1h 30m" */
export function formatDurationShort(ms: number): string {
  let rest = Math.round(ms / SECOND);
  const parts: string[] = [];
  for (const [unit, size] of [['d', 86400], ['h', 3600], ['m', 60], ['s', 1]] as const) {
    const n = Math.floor(rest / size);
    if (n > 0) {
      parts.push(`${n}${unit}`);
      rest -= n * size;
    }
  }
  return parts.join(' ') || '0s';
}
