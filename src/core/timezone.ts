/**
 * Time-zone aware wall-clock -> absolute instant conversion, without any
 * third-party library. Uses Intl, which ships with Node/Electron.
 */
import { DAY } from './types';

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(zone: string): Intl.DateTimeFormat {
  let f = formatters.get(zone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
    });
    formatters.set(zone, f);
  }
  return f;
}

export function isValidTimeZone(zone: string): boolean {
  try {
    formatterFor(zone);
    return true;
  } catch {
    return false;
  }
}

export function getSystemTimeZone(): string {
  return new Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
}

/** Offset of `zone` from UTC at instant `ts`, in ms (e.g. New York in winter = -5h). */
export function getZoneOffsetMs(ts: number, zone: string): number {
  const whole = ts - (((ts % 1000) + 1000) % 1000);
  const parts = formatterFor(zone).formatToParts(new Date(whole));
  const get = (type: string): number => Number(parts.find((p) => p.type === type)?.value);
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
  return asUtc - whole;
}

export type WallClockResolution = 'exact' | 'ambiguous-earlier' | 'gap-shifted-forward';

export interface ResolvedWallClock {
  timestamp: number;
  resolution: WallClockResolution;
}

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_RE = /^(\d{2}):(\d{2})$/;

export function isValidLocalDate(localDate: string): boolean {
  const m = DATE_RE.exec(localDate);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (y < 1970 || y > 9999) return false;
  const check = new Date(Date.UTC(y, mo - 1, d));
  return check.getUTCFullYear() === y && check.getUTCMonth() === mo - 1 && check.getUTCDate() === d;
}

export function isValidLocalTime(localTime: string): boolean {
  const m = TIME_RE.exec(localTime);
  if (!m) return false;
  return Number(m[1]) <= 23 && Number(m[2]) <= 59;
}

/**
 * Convert a wall-clock date/time in an IANA zone to an absolute instant.
 *
 * DST edge cases follow the common "compatible" convention:
 * - A time that does not exist (spring-forward gap) moves forward by the gap.
 * - A time that happens twice (fall-back) resolves to the earlier occurrence.
 */
export function resolveWallClock(localDate: string, localTime: string, zone: string): ResolvedWallClock {
  if (!isValidLocalDate(localDate)) throw new RangeError(`Invalid date: ${localDate}`);
  if (!isValidLocalTime(localTime)) throw new RangeError(`Invalid time: ${localTime}`);
  if (!isValidTimeZone(zone)) throw new RangeError(`Invalid time zone: ${zone}`);

  const d = DATE_RE.exec(localDate)!;
  const t = TIME_RE.exec(localTime)!;
  const guess = Date.UTC(Number(d[1]), Number(d[2]) - 1, Number(d[3]), Number(t[1]), Number(t[2]));

  const offsetBefore = getZoneOffsetMs(guess - DAY, zone);
  const offsetAfter = getZoneOffsetMs(guess + DAY, zone);

  const valid = new Set<number>();
  for (const offset of [offsetBefore, offsetAfter]) {
    const candidate = guess - offset;
    if (getZoneOffsetMs(candidate, zone) === offset) valid.add(candidate);
  }

  if (valid.size > 0) {
    const sorted = [...valid].sort((a, b) => a - b);
    return { timestamp: sorted[0], resolution: sorted.length > 1 ? 'ambiguous-earlier' : 'exact' };
  }
  return { timestamp: guess - offsetBefore, resolution: 'gap-shifted-forward' };
}
