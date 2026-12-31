import { describe, expect, it } from 'vitest';
import { DeadlineClock } from '../src/core/clock';
import { describeSchedule, isScheduled, runState, streak, type RoutineInput } from '../src/core/routines';
import { RoutineStore } from '../src/main/routine-store';
import { MAX_CUSTOM_THEMES, THEMES, parseCustomTheme, setColour, toHex } from '../src/core/themes';
import { DEFAULT_SETTINGS, applySettingsPatch, sanitizeSettings } from '../src/core/settings';
import { freshDb, ok, stack, world } from './helpers';

const input = (over: Partial<RoutineInput> = {}): RoutineInput => ({ name: 'Morning', items: [{ title: 'Wake up' }, { title: 'Exercise' }], schedule: { type: 'daily', days: [], every: 1 }, ...over });
const setup = (start = '2026-12-21T08:00:00Z') => {
  const w = world(start); // a Monday
  const db = freshDb();
  const make = () => new RoutineStore(db, { now: w.deps.now, zone: w.deps.systemZone });
  return { w, db, store: make(), make };
};
const DAY = 86_400_000;
const runs = (db: ReturnType<typeof freshDb>) => Number((db.prepare('SELECT COUNT(*) n FROM routine_runs').get() as { n: number }).n);

describe('schedules', () => {
  it('daily, chosen weekdays, weekly and every-N-days', () => {
    const on = (type: 'daily' | 'weekdays' | 'weekly' | 'interval', days: number[], every: number) =>
      ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-28'].filter((d) => isScheduled({ type, days, every }, '2026-12-21', d));
    expect(on('daily', [], 1)).toHaveLength(5);
    expect(on('weekdays', [1, 3], 1)).toEqual(['2026-12-21', '2026-12-23', '2026-12-28']);
    expect(on('weekly', [1], 1)).toEqual(['2026-12-21', '2026-12-28']);
    expect(on('interval', [], 3)).toEqual(['2026-12-21', '2026-12-24']);
    expect(describeSchedule({ type: 'weekdays', days: [3, 1], every: 1 })).toBe('Mon, Wed');
  });
  it('rejects incomplete routines', () => {
    const { store } = setup();
    for (const bad of [input({ name: ' ' }), input({ items: [] }), input({ schedule: { type: 'weekdays', days: [], every: 1 } }), input({ reminder: true })]) expect(store.save(bad).ok).toBe(false);
  });
});

describe('daily records', () => {
  it('are never duplicated by repeated syncs or restarts, and missed days are recorded', () => {
    const { w, db, store, make } = setup();
    const id = ok(store.save(input()));
    for (let i = 0; i < 5; i++) make().list();
    expect(runs(db)).toBe(1);
    const [a] = store.list()[0].today!.items;
    store.check(id, a.itemId, true);
    w.sleep(3 * DAY); // closed for three days
    const view = make().list()[0];
    make().list();
    expect(runs(db)).toBe(4);
    expect(view.history.map((r) => runState(r, '2026-12-24'))).toEqual(['missed', 'missed', 'missed']);
    expect(view.history[2].items[0].done).toBe(true); // partial progress is kept
    expect(view.today!.items.every((i) => !i.done)).toBe(true);
  });
  it('completion, streak, and editing keeps the past as it was', () => {
    const { w, store } = setup();
    const id = ok(store.save(input()));
    const doAll = () => store.list()[0].today!.items.forEach((i) => store.check(id, i.itemId, true));
    doAll();
    w.sleep(DAY);
    doAll();
    expect(streak(store.list()[0], '2026-12-22')).toBe(2);
    const v = store.list()[0];
    ok(store.save(input({ name: 'New', items: [v.items[0], { title: 'Read' }] }), id));
    const after = store.list()[0];
    expect(after.today!.items.map((i) => [i.title, i.done])).toEqual([['Wake up', true], ['Read', false]]);
    expect(after.history[0].items.map((i) => i.title)).toEqual(['Wake up', 'Exercise']);
  });
  it('paused days are not counted as missed; resume continues; delete removes history', () => {
    const { w, db, store } = setup();
    const id = ok(store.save(input()));
    store.setPaused(id, true);
    expect(runs(db)).toBe(0);
    w.sleep(4 * DAY);
    expect(store.list()[0].history).toHaveLength(0);
    store.setPaused(id, false);
    expect(store.list()[0].today).not.toBeNull();
    expect(runs(db)).toBe(1);
    store.remove(id);
    expect(runs(db)).toBe(0);
  });
  it('travelling west (the date goes back) creates nothing new', () => {
    const { w, db, store } = setup('2026-12-21T00:30:00Z');
    ok(store.save(input()));
    w.setZone('America/New_York'); // still the 20th there
    store.list();
    w.setZone('UTC');
    store.list();
    expect(runs(db)).toBe(1);
  });
  it('a reminder fires once a day through the deadline clock', () => {
    const { w, store } = setup();
    ok(store.save(input({ time: '09:00', reminder: true })));
    const clock = new DeadlineClock([store.asDeadlineSource()], w.deps);
    let n = 0;
    clock.on('reached', () => n++);
    clock.start();
    w.advance(2 * 3_600_000);
    expect(n).toBe(1);
    w.advance(DAY);
    expect(n).toBe(2);
  });
});

describe('game mode and tasks', () => {
  it('a deadline passing with the character switched off stays overdue without a fall, also after switching back on', () => {
    const s = stack();
    s.consequencesEnabled.value = false; // what Game Mode off does
    ok(s.tasks.create({ title: 't', dueDate: '2026-12-19', dueTime: '10:05', dueTimeZone: 'UTC', consequenceMode: 'strict' }));
    s.clock.start();
    s.w.advance(600_000);
    s.consequencesEnabled.value = true;
    s.w.advance(DAY);
    expect(s.deaths).toHaveLength(0);
    expect(s.tasks.list()[0].consequenceMode).toBe('strict');
    expect(DEFAULT_SETTINGS.app.gameMode).toBe(true);
  });
});

describe('custom themes', () => {
  const custom = parseCustomTheme({ ...THEMES[1], id: 'custom-one', name: 'Mine' })!;
  it('edits colours, keeps button text readable and survives settings round trips', () => {
    const edited = setColour(setColour(custom, 'accent', '#ffee00'), 'selection', '#112233');
    expect(edited.tokens.accentContrast).toBe('#000000');
    expect(toHex(edited.tokens.selection)).toBe('#112233');
    const s = applySettingsPatch(DEFAULT_SETTINGS, { app: { customThemes: [edited], themeId: edited.id } });
    expect(sanitizeSettings(JSON.parse(JSON.stringify(s))).app.themeId).toBe('custom-one');
    expect(applySettingsPatch(s, { app: { customThemes: [] } }).app.themeId).toBe('crimson-oath');
  });
  it('rejects imports that are not plain colours', () => {
    expect(parseCustomTheme({ name: 'x', tokens: { ...custom.tokens, bg: 'url(http://evil)' } })).toBeNull();
    expect(parseCustomTheme({ name: 'x', tokens: { ...custom.tokens, bg: 'red;}body{display:none' } })).toBeNull();
    expect(parseCustomTheme({ tokens: custom.tokens })).toBeNull();
    expect(parseCustomTheme('nonsense')).toBeNull();
    expect(THEMES).toHaveLength(7);
    expect(MAX_CUSTOM_THEMES).toBeGreaterThan(5);
  });
});
