import { describe, expect, it } from 'vitest';
import { addDays, addMonths, daysInMonth, formatDate, formatTime, monthGrid, parseDateInput, parseKey, parseTimeInput, resolveDateFormat, resolveTimeFormat, shortcutValue, wallClock, weekdayOf } from '../src/core/datetime';
import { resolveWallClock } from '../src/core/timezone';

describe('calendar arithmetic', () => {
  it('knows month lengths and leap years, including century rules', () => {
    expect([daysInMonth(2027, 1), daysInMonth(2027, 4), daysInMonth(2027, 2), daysInMonth(2028, 2), daysInMonth(2000, 2), daysInMonth(2100, 2)]).toEqual([31, 30, 28, 29, 29, 28]);
    expect(parseKey('2027-02-29')).toBeNull();
    expect(parseKey('2028-02-29')).not.toBeNull();
  });
  it('adds days and months across boundaries without drifting', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2027-03-13', 1)).toBe('2027-03-14'); // US DST day
    expect(addDays('2027-03-14', 1)).toBe('2027-03-15');
    expect(addMonths('2027-01-31', 1)).toBe('2027-02-28');
    expect(addMonths('2028-02-29', 12)).toBe('2029-02-28');
    expect(addMonths('2027-01-15', -1)).toBe('2026-12-15');
  });
  it('never skips or repeats a day over two whole years', () => {
    let d = '2027-01-01';
    const seen = new Set<string>();
    for (let i = 0; i < 731; i++) { seen.add(d); d = addDays(d, 1); }
    expect(seen.size).toBe(731);
    expect(d).toBe('2029-01-01');
  });
  it('lays out a 6-week grid with weekdays in the right columns', () => {
    for (const start of [0, 1] as const) {
      const grid = monthGrid(2026, 12, start);
      expect(grid).toHaveLength(42);
      grid.forEach((k, i) => expect(weekdayOf(k)).toBe((start + i) % 7));
      expect(grid).toContain('2026-12-01');
      expect(grid).toContain('2026-12-31');
    }
  });
});

describe('date formats are display only', () => {
  it('formats and parses the three formats back to the same stored value', () => {
    for (const f of ['dmy', 'mdy', 'ymd'] as const) expect(parseDateInput(formatDate('2027-03-04', f), f)).toBe('2027-03-04');
    expect(formatDate('2027-03-04', 'dmy')).toBe('04/03/2027');
    expect(formatDate('2027-03-04', 'mdy')).toBe('03/04/2027');
    expect(parseDateInput('2027-03-04', 'dmy')).toBe('2027-03-04');
  });
  it('rejects impossible or ambiguous input', () => {
    expect(parseDateInput('31/02/2027', 'dmy')).toBeNull();
    expect(parseDateInput('13/13/2027', 'mdy')).toBeNull();
    expect(parseDateInput('1/2/27', 'dmy')).toBeNull();
    expect(parseDateInput('soon', 'dmy')).toBeNull();
  });
  it('"system" follows the locale', () => {
    expect([resolveDateFormat('system', 'en-GB'), resolveDateFormat('system', 'en-US'), resolveDateFormat('system', 'sv-SE')]).toEqual(['dmy', 'mdy', 'ymd']);
    expect([resolveTimeFormat('system', 'en-US'), resolveTimeFormat('system', 'de-DE')]).toEqual(['12', '24']);
  });
});

describe('time entry', () => {
  it('reads common ways of typing a time', () => {
    const cases: Array<[string, string]> = [['19:30', '19:30'], ['1930', '19:30'], ['7:30 pm', '19:30'], ['7pm', '19:00'], ['12am', '00:00'], ['12 PM', '12:00'], ['7 a.m.', '07:00'], ['07.05', '07:05'], ['0', '00:00']];
    for (const [input, want] of cases) expect(parseTimeInput(input), input).toBe(want);
  });
  it('rejects invalid times', () => {
    for (const bad of ['24:00', '12:60', '13pm', '0am', 'noon', '', '7:5']) expect(parseTimeInput(bad), bad).toBeNull();
  });
  it('shows 12-hour times correctly around midnight and noon', () => {
    expect(['00:05', '12:00', '23:59'].map((t) => formatTime(t, '12'))).toEqual(['12:05 AM', '12:00 PM', '11:59 PM']);
    expect(formatTime('23:59', '24')).toBe('23:59');
  });
});

describe('shortcuts', () => {
  const now = Date.parse('2026-12-31T20:00:00Z');
  it('are computed in the zone the deadline will use', () => {
    expect(shortcutValue('now', now, 'UTC')).toEqual({ date: '2026-12-31', time: '20:00' });
    expect(shortcutValue('now', now, 'Asia/Kolkata')).toEqual({ date: '2027-01-01', time: '01:30' });
    expect(shortcutValue('tomorrow', now, 'UTC')).toEqual({ date: '2027-01-01', time: '20:00' });
    expect(shortcutValue('morning', now, 'Asia/Kolkata')).toEqual({ date: '2027-01-02', time: '09:00' });
    expect(shortcutValue('evening', now, 'UTC')).toEqual({ date: '2027-01-01', time: '18:00' });
  });
  it('"In 1 hour" is one real hour even across a clock change', () => {
    const before = Date.parse('2027-03-14T06:30:00Z'); // 01:30 in New York, clocks jump at 02:00
    const v = shortcutValue('hour', before, 'America/New_York');
    expect(v).toEqual({ date: '2027-03-14', time: '03:30' });
    expect(resolveWallClock(v.date, v.time, 'America/New_York').timestamp - before).toBe(3_600_000);
  });
  it('round-trips through the unchanged deadline engine', () => {
    for (const zone of ['UTC', 'Asia/Kolkata', 'America/New_York', 'Australia/Lord_Howe']) {
      const w = wallClock(now, zone);
      expect(resolveWallClock(w.date, w.time, zone).timestamp).toBe(now);
    }
  });
});
