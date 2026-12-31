import { describe, expect, it } from 'vitest';
import { computeRemaining, evaluateCountdown } from '../src/core/deadline-engine';
import { getZoneOffsetMs, resolveWallClock } from '../src/core/timezone';
import { formatCompact, formatInline, parseDurationList, parseDurationMs, formatDurationShort, segmentsFor } from '../src/core/format';
import { glowFor, urgencyFor } from '../src/core/urgency';
import { chooseLayout } from '../src/core/layout';
import { DAY, HOUR, MINUTE, SECOND, type Countdown } from '../src/core/types';

const utc = (s: string) => Date.parse(s);

describe('computeRemaining', () => {
  it('counts down to a date several years away (31/12/2027 23:59 from 2026-12-19 10:00 UTC)', () => {
    const target = resolveWallClock('2027-12-31', '23:59', 'UTC').timestamp;
    const now = utc('2026-12-19T10:00:00Z');
    const r = computeRemaining(target, now);
    expect(r.days).toBe(377);
    expect(r.hours).toBe(13);
    expect(r.minutes).toBe(59);
    expect(r.seconds).toBe(0);
    expect(formatInline(r)).toBe('377 DAYS : 13 HOURS : 59 MINUTES : 00 SECONDS');
    expect(formatCompact(r)).toBe('377d 13h 59m 00s');
  });

  it('is derived from timestamps only: same result no matter how often it is called or skipped', () => {
    const target = utc('2030-01-01T00:00:00Z');
    const a = computeRemaining(target, utc('2029-12-31T23:59:50Z'));
    const b = computeRemaining(target, utc('2029-12-31T23:59:50Z'));
    expect(a).toEqual(b);
    // jump straight ahead (as after sleep): no intermediate ticks needed
    const c = computeRemaining(target, utc('2029-12-31T23:59:59Z'));
    expect(c.seconds).toBe(1);
  });

  it('crosses midnight correctly', () => {
    const target = utc('2027-01-02T00:00:30Z');
    expect(computeRemaining(target, utc('2027-01-01T23:59:50Z')).seconds).toBe(40);
    const after = computeRemaining(target, utc('2027-01-02T00:00:10Z'));
    expect([after.minutes, after.seconds]).toEqual([0, 20]);
  });

  it('shows 00 only at the exact target and reports reached at/after it', () => {
    const target = 1_800_000_000_000;
    const justBefore = computeRemaining(target, target - 400);
    expect(justBefore.reached).toBe(false);
    expect(justBefore.seconds).toBe(1);
    const exact = computeRemaining(target, target);
    expect(exact.reached).toBe(true);
    expect(exact.totalMs).toBe(0);
    const later = computeRemaining(target, target + 5_000);
    expect(later.reached).toBe(true);
    expect(later.overdueMs).toBe(5_000);
  });

  it('measures real elapsed time across a DST change (not calendar days)', () => {
    // New York clocks spring forward on 2027-03-14. 24 real hours before target is "1 day".
    const target = resolveWallClock('2027-03-15', '12:00', 'America/New_York').timestamp;
    const r = computeRemaining(target, target - 24 * HOUR);
    expect([r.days, r.hours]).toEqual([1, 0]);
  });
});

describe('resolveWallClock / time zones', () => {
  it('resolves ordinary times', () => {
    expect(resolveWallClock('2027-12-31', '23:59', 'UTC')).toEqual({ timestamp: utc('2027-12-31T23:59:00Z'), resolution: 'exact' });
    expect(resolveWallClock('2027-07-01', '09:00', 'Asia/Kolkata').timestamp).toBe(utc('2027-07-01T03:30:00Z'));
    expect(resolveWallClock('2027-01-15', '09:00', 'America/New_York').timestamp).toBe(utc('2027-01-15T14:00:00Z'));
    expect(resolveWallClock('2027-07-15', '09:00', 'America/New_York').timestamp).toBe(utc('2027-07-15T13:00:00Z'));
  });

  it('moves a non-existent spring-forward time forward', () => {
    const r = resolveWallClock('2027-03-14', '02:30', 'America/New_York');
    expect(r.resolution).toBe('gap-shifted-forward');
    expect(r.timestamp).toBe(utc('2027-03-14T07:30:00Z')); // 03:30 EDT
  });

  it('picks the first occurrence of a repeated fall-back time', () => {
    const r = resolveWallClock('2027-11-07', '01:30', 'America/New_York');
    expect(r.resolution).toBe('ambiguous-earlier');
    expect(r.timestamp).toBe(utc('2027-11-07T05:30:00Z')); // 01:30 EDT
  });

  it('handles half-hour DST (Lord Howe) and southern hemisphere', () => {
    expect(getZoneOffsetMs(utc('2027-01-15T00:00:00Z'), 'Australia/Lord_Howe')).toBe(11 * HOUR);
    expect(getZoneOffsetMs(utc('2027-07-15T00:00:00Z'), 'Australia/Lord_Howe')).toBe(10.5 * HOUR);
    expect(resolveWallClock('2027-01-15', '12:00', 'Australia/Sydney').timestamp).toBe(utc('2027-01-15T01:00:00Z'));
  });

  it('rejects impossible input', () => {
    expect(() => resolveWallClock('2027-02-30', '10:00', 'UTC')).toThrow();
    expect(() => resolveWallClock('2027-02-10', '24:00', 'UTC')).toThrow();
    expect(() => resolveWallClock('2027-02-10', '10:00', 'Not/AZone')).toThrow();
  });
});

describe('formatting', () => {
  const r = computeRemaining(1_000_000 + (2 * DAY + 4 * HOUR + 32 * MINUTE + 8 * SECOND), 1_000_000);
  it('inline matches the specified style, using singular labels for 1', () => {
    expect(formatInline(r)).toBe('2 DAYS : 04 HOURS : 32 MINUTES : 08 SECONDS');
    const one = computeRemaining(1_000_000 + DAY + HOUR + MINUTE + SECOND, 1_000_000);
    expect(formatInline(one)).toBe('1 DAY : 01 HOUR : 01 MINUTE : 01 SECOND');
  });
  it('compact can trim leading zero units but keeps seconds', () => {
    const small = computeRemaining(1_000_000 + 5 * MINUTE + 3 * SECOND, 1_000_000);
    expect(formatCompact(small, true)).toBe('05m 03s');
    expect(formatCompact(small, false)).toBe('0d 00h 05m 03s');
    expect(segmentsFor(r).map((s) => s.value)).toEqual(['2', '04', '32', '08']);
  });
  it('parses durations', () => {
    expect(parseDurationMs('2d 3h 30m')).toBe(2 * DAY + 3 * HOUR + 30 * MINUTE);
    expect(parseDurationMs('90m')).toBe(90 * MINUTE);
    expect(parseDurationMs('1w')).toBe(7 * DAY);
    expect(parseDurationMs('abc')).toBeNull();
    expect(parseDurationMs('5')).toBeNull();
    expect(parseDurationList('7d, 1d, 10m, 1d')).toEqual([7 * DAY, DAY, 10 * MINUTE]);
    expect(parseDurationList('7d, nonsense')).toBeNull();
    expect(formatDurationShort(90 * MINUTE)).toBe('1h 30m');
  });
});

describe('urgency', () => {
  it('follows the specified thresholds', () => {
    expect(urgencyFor(8 * DAY, false)).toBe('calm');
    expect(urgencyFor(7 * DAY, false)).toBe('week');
    expect(urgencyFor(DAY, false)).toBe('day');
    expect(urgencyFor(HOUR, false)).toBe('hour');
    expect(urgencyFor(10 * MINUTE, false)).toBe('critical');
    expect(urgencyFor(0, true)).toBe('expired');
  });
  it('glow respects intensity, animation and colour; time-up never pulses', () => {
    const base = { intensity: 60, animate: true, color: '#e0353f' };
    expect(glowFor('hour', base).pulse).toBe(true);
    expect(glowFor('hour', { ...base, animate: false }).pulse).toBe(false);
    expect(glowFor('expired', base).pulse).toBe(false);
    expect(glowFor('day', { ...base, intensity: 0 }).alpha).toBe(0);
    expect(glowFor('day', { ...base, intensity: 100 }).alpha).toBeGreaterThan(glowFor('day', base).alpha);
    expect(glowFor('week', { ...base, color: '#0000ff' }).rgb).toBe('0, 0, 255');
    const order = (['calm', 'week', 'day', 'hour', 'critical'] as const).map((l) => glowFor(l, base).alpha);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });
});

describe('layout fallback', () => {
  const r = computeRemaining(1_000_000_000 + 379 * DAY, 1_000_000_000);
  it('keeps the preferred layout when it fits and degrades when it does not', () => {
    expect(chooseLayout('inline', 700, 60, r, true)).toBe('inline');
    expect(chooseLayout('inline', 360, 96, r, true)).toBe('blocks');
    expect(chooseLayout('blocks', 150, 40, r, true)).toBe('compact');
    expect(chooseLayout('compact', 700, 200, r, true)).toBe('compact');
  });
});

describe('evaluateCountdown', () => {
  const c: Countdown = {
    id: 'a', title: 't', description: '', localDate: '2027-01-01', localTime: '00:00', timeZone: 'UTC', followSystemZone: false,
    targetTimestamp: utc('2027-01-01T00:00:00Z'), isPrimary: true, notifyBeforeMs: [], createdAt: 0, updatedAt: 0, reachedAt: null, archivedAt: null,
  };
  it('derives status from time, independent of stored flags', () => {
    expect(evaluateCountdown(c, utc('2026-12-31T00:00:00Z')).status).toBe('running');
    expect(evaluateCountdown(c, utc('2027-01-01T00:00:01Z')).status).toBe('reached');
    expect(evaluateCountdown({ ...c, archivedAt: 5 }, 0).status).toBe('archived');
  });
});
