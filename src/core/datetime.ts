/**
 * Display and editing helpers for the date/time pickers.
 *
 * Stored values never change shape: a date is always "YYYY-MM-DD" and a time
 * "HH:mm". Formats below only affect what is shown and typed. Calendar maths is
 * done on civil dates in UTC, so no time zone or daylight-saving shift can move
 * a day by one. Turning a date + time into an instant stays in timezone.ts.
 */
export type DateFormat = 'system' | 'dmy' | 'mdy' | 'ymd';
export type TimeFormat = 'system' | '12' | '24';

export interface CivilDate {
  y: number;
  m: number; // 1-12
  d: number;
}

const pad = (n: number, w = 2): string => String(n).padStart(w, '0');

export const toKey = ({ y, m, d }: CivilDate): string => `${pad(y, 4)}-${pad(m)}-${pad(d)}`;

export function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function parseKey(key: string): CivilDate | null {
  const x = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (!x) return null;
  const c = { y: Number(x[1]), m: Number(x[2]), d: Number(x[3]) };
  return c.m >= 1 && c.m <= 12 && c.d >= 1 && c.d <= daysInMonth(c.y, c.m) ? c : null;
}

export function addDays(key: string, n: number): string {
  const c = parseKey(key)!;
  const d = new Date(Date.UTC(c.y, c.m - 1, c.d + n));
  return toKey({ y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() });
}

/** Move by months, clamping to the last day (31 Jan + 1 month = 28/29 Feb). */
export function addMonths(key: string, n: number): string {
  const c = parseKey(key)!;
  const total = c.y * 12 + (c.m - 1) + n;
  const y = Math.floor(total / 12);
  const m = total - y * 12 + 1;
  return toKey({ y, m, d: Math.min(c.d, daysInMonth(y, m)) });
}

/** 0 = Sunday ... 6 = Saturday */
export function weekdayOf(key: string): number {
  const c = parseKey(key)!;
  return new Date(Date.UTC(c.y, c.m - 1, c.d)).getUTCDay();
}

/** Six weeks of date keys covering a month, starting on `weekStart` (0 = Sunday, 1 = Monday). */
export function monthGrid(y: number, m: number, weekStart: 0 | 1): string[] {
  const first = toKey({ y, m, d: 1 });
  const lead = (weekdayOf(first) - weekStart + 7) % 7;
  const start = addDays(first, -lead);
  return Array.from({ length: 42 }, (_, i) => addDays(start, i));
}

export function resolveDateFormat(f: DateFormat, locale?: string): Exclude<DateFormat, 'system'> {
  if (f !== 'system') return f;
  const order = new Intl.DateTimeFormat(locale, { year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(new Date(Date.UTC(2001, 1, 3)))
    .map((p) => p.type)
    .filter((t) => t === 'day' || t === 'month' || t === 'year');
  return order[0] === 'year' ? 'ymd' : order[0] === 'month' ? 'mdy' : 'dmy';
}

export function resolveTimeFormat(f: TimeFormat, locale?: string): '12' | '24' {
  if (f !== 'system') return f;
  return new Intl.DateTimeFormat(locale, { hour: 'numeric' }).resolvedOptions().hour12 ? '12' : '24';
}

export const DATE_PLACEHOLDER = { dmy: 'DD/MM/YYYY', mdy: 'MM/DD/YYYY', ymd: 'YYYY-MM-DD' } as const;

export function formatDate(key: string, f: DateFormat, locale?: string): string {
  const c = parseKey(key);
  if (!c) return key;
  const r = resolveDateFormat(f, locale);
  if (r === 'ymd') return key;
  return r === 'dmy' ? `${pad(c.d)}/${pad(c.m)}/${c.y}` : `${pad(c.m)}/${pad(c.d)}/${c.y}`;
}

/** Read typed text in the chosen format. ISO (YYYY-MM-DD) is always accepted. Null if not a real date. */
export function parseDateInput(text: string, f: DateFormat, locale?: string): string | null {
  const t = text.trim();
  const iso = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(t);
  let y: number, m: number, d: number;
  if (iso) [y, m, d] = [Number(iso[1]), Number(iso[2]), Number(iso[3])];
  else {
    const x = /^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{4})$/.exec(t);
    const r = resolveDateFormat(f, locale);
    if (!x || r === 'ymd') return null;
    [d, m] = r === 'dmy' ? [Number(x[1]), Number(x[2])] : [Number(x[2]), Number(x[1])];
    y = Number(x[3]);
  }
  const key = toKey({ y, m, d });
  return y >= 1970 && parseKey(key) ? key : null;
}

export function splitTime(value: string): { h: number; min: number } | null {
  const x = /^(\d{2}):(\d{2})$/.exec(value);
  if (!x || Number(x[1]) > 23 || Number(x[2]) > 59) return null;
  return { h: Number(x[1]), min: Number(x[2]) };
}

export const joinTime = (h: number, min: number): string => `${pad(h)}:${pad(min)}`;

export function formatTime(value: string, f: TimeFormat, locale?: string): string {
  const t = splitTime(value);
  if (!t) return value;
  if (resolveTimeFormat(f, locale) === '24') return value;
  return `${t.h % 12 === 0 ? 12 : t.h % 12}:${pad(t.min)} ${t.h < 12 ? 'AM' : 'PM'}`;
}

/** Accepts "19:30", "1930", "7:30 pm", "7pm", "7 a.m.", "07.05". Null when unclear or impossible. */
export function parseTimeInput(text: string): string | null {
  const t = text.trim().toLowerCase().replace(/\./g, (dot, i: number, s: string) => (/\d/.test(s[i - 1] ?? '') && /\d/.test(s[i + 1] ?? '') ? ':' : ''));
  const x = /^(\d{1,2})(?::?(\d{2}))?\s*(am|pm)?$/.exec(t);
  if (!x) return null;
  let h = Number(x[1]);
  const min = x[2] === undefined ? 0 : Number(x[2]);
  if (x[3]) {
    if (h < 1 || h > 12) return null;
    h = (h % 12) + (x[3] === 'pm' ? 12 : 0);
  }
  return h <= 23 && min <= 59 ? joinTime(h, min) : null;
}

/** The wall-clock date and time of an instant in a zone. */
export function wallClock(ts: number, zone: string): { date: string; time: string } {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(new Date(ts));
  const get = (type: string): number => Number(parts.find((p) => p.type === type)?.value);
  return { date: toKey({ y: get('year'), m: get('month'), d: get('day') }), time: joinTime(get('hour'), get('minute')) };
}

export type ShortcutId = 'now' | 'hour' | 'tomorrow' | 'morning' | 'evening';
export const SHORTCUTS: Array<{ id: ShortcutId; label: string }> = [
  { id: 'now', label: 'Now' },
  { id: 'hour', label: 'In 1 hour' },
  { id: 'tomorrow', label: 'Tomorrow' },
  { id: 'morning', label: 'Tomorrow morning' },
  { id: 'evening', label: 'Tomorrow evening' },
];

/** Values for a shortcut, in the zone the deadline will be saved in. It only fills fields; it saves nothing. */
export function shortcutValue(id: ShortcutId, now: number, zone: string): { date: string; time: string } {
  if (id === 'now') return wallClock(now, zone);
  if (id === 'hour') return wallClock(now + 3_600_000, zone);
  const today = wallClock(now, zone);
  const date = addDays(today.date, 1);
  return { date, time: id === 'morning' ? '09:00' : id === 'evening' ? '18:00' : today.time };
}
