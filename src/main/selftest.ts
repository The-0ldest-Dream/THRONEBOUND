/**
 * Real-Electron self test. Run with `npm run selftest` (needs a display; on a
 * headless Linux box use xvfb-run). It starts the actual app with a throwaway
 * data folder and checks windows, IPC and the deadline clock end to end.
 * It does NOT cover Windows-only behaviour (tray, startup, sleep, DPI).
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { app, screen, type BrowserWindow } from 'electron';
import type { OverlayManager, PageLoader } from './overlay-manager';
import { boundsFor } from '../core/overlay-geometry';
import type { Runtime } from './runtime';
import type { ReachedEvent } from '../core/clock';
import { collectGlowFingerprint } from './glow-fingerprint';
import { runUiTests } from './selftest-ui';

interface Ctx {
  userData: string;
  getRuntime: () => Runtime;
  overlay: OverlayManager;
  restart: () => Runtime;
  loader: PageLoader;
  mainWindow: () => BrowserWindow | null;
  showMainWindow: () => void;
}

const DONE = Symbol('done');
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

export async function runSelfTest(ctx: Ctx): Promise<void> {
  const results: Array<{ name: string; ok: boolean; detail?: string }> = [];
  const check = (name: string, ok: boolean, detail?: string): void => {
    results.push({ name, ok, detail });
  };
  const waitFor = async (fn: () => boolean | Promise<boolean>, ms = 8000): Promise<boolean> => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      if (await fn()) return true;
      await sleep(100);
    }
    return false;
  };

  // Two parts, so each stays short: "core" (windows, clock, glow) and "ui" (clicking through the app).
  const part = process.env.THRONEBOUND_SELFTEST_PART ?? 'all';
  try {
    if (part === 'ui') {
      await runUiTests({ getRuntime: ctx.getRuntime, restart: ctx.restart, showMainWindow: ctx.showMainWindow, mainWindow: ctx.mainWindow, check });
      throw DONE;
    }
    let rt = ctx.getRuntime();
    const reached: ReachedEvent[] = [];
    let off = rt.clock.on('reached', (e) => reached.push(e));

    // 1. Overlay window exists with the right properties
    await waitFor(() => ctx.overlay.allWindows().length === 1);
    const win = ctx.overlay.allWindows()[0];
    check('overlay window is created', Boolean(win));
    check('overlay never takes keyboard focus', win.isFocusable() === false);
    check('overlay is always on top', win.isAlwaysOnTop());
    const display = screen.getPrimaryDisplay();
    const want = boundsFor(rt.settings.get().overlay, display.workArea);
    const got = win.getBounds();
    check('overlay sits in the top-right corner', got.x === want.x && got.y === want.y && got.x + got.width + 24 === display.workArea.x + display.workArea.width, JSON.stringify({ got, want }));
    await waitFor(async () => (await win.webContents.executeJavaScript('typeof window.thronebound')) === 'object');

    // 2. IPC end to end: create a far-future countdown through the real bridge
    const created = (await win.webContents.executeJavaScript(
      `window.thronebound.countdowns.create({title:'Final Deadline',localDate:'2027-12-31',localTime:'23:59',notifyBeforeMs:[]})`,
    )) as { ok: boolean };
    check('create countdown through the IPC bridge', created.ok === true);
    await sleep(600);
    const text = (await win.webContents.executeJavaScript('document.body.innerText')) as string;
    check('overlay shows the title and unit labels', /Final Deadline/i.test(text) && /DAYS/.test(text) && /SECONDS|SEC/.test(text), text.replace(/\s+/g, ' '));
    const bad = (await win.webContents.executeJavaScript(`window.thronebound.countdowns.create({title:'',localDate:'2020-01-01',localTime:'99:99'})`)) as { ok: boolean };
    check('invalid input is rejected over IPC', bad.ok === false);

    // 3. Settings change reaches the window
    await win.webContents.executeJavaScript(`window.thronebound.settings.update({overlay:{layout:'compact'}})`);
    await sleep(500);
    const compactText = (await win.webContents.executeJavaScript('document.body.innerText')) as string;
    check('compact format renders as 379d-style text', /\d+d \d\dh \d\dm \d\ds/.test(compactText), compactText.replace(/\s+/g, ' '));
    await win.webContents.executeJavaScript(`window.thronebound.settings.update({overlay:{layout:'blocks'}})`);

    // 4. Deadline reached: fire once, overlay shows TIME'S UP, resume does not repeat it
    const list = rt.service.list();
    const id = list[0].id;
    rt.db.prepare('UPDATE countdowns SET target_ts = ? WHERE id = ?').run(Date.now() + 2500, id);
    rt.clock.poke();
    check('countdown reaches zero and the clock reports it', await waitFor(() => reached.length === 1, 6000));
    rt.clock.handleResume();
    rt.clock.handleResume();
    await sleep(500);
    check('"reached" is reported only once even after resume', reached.length === 1);
    await sleep(600);
    const upText = (await win.webContents.executeJavaScript('document.body.innerText')) as string;
    check("overlay shows TIME'S UP", /TIME'S UP/i.test(upText), upText.replace(/\s+/g, ' '));
    check('reached state is persisted', rt.service.list().find((c) => c.id === id)?.reachedAt !== null);

    // 5. Restart: same data, no second "reached"
    off();
    rt = ctx.restart();
    const again: ReachedEvent[] = [];
    off = rt.clock.on('reached', (e) => again.push(e));
    await sleep(1500);
    check('data survives a restart', rt.service.list().length === 1 && rt.service.list()[0].title === 'Final Deadline');
    check('restart does not re-fire a deadline that was already handled', again.length === 0);

    // 6. Overlay independent of the main window; tray-style close keeps the app alive
    ctx.showMainWindow();
    await waitFor(() => ctx.mainWindow() !== null);
    const mw = ctx.mainWindow()!;
    await sleep(800);
    mw.close();
    await sleep(300);
    check('closing the main window hides it instead of quitting', !mw.isDestroyed() && !mw.isVisible());
    check('overlay keeps running with the main window closed', ctx.overlay.allWindows().length === 1 && ctx.overlay.allWindows()[0].isVisible());

    // 7. Pin and visibility settings
    rt.settings.update({ overlay: { pinned: true } });
    const w2 = ctx.overlay.allWindows()[0];
    const before = w2.getBounds();
    ctx.overlay.beginDrag(w2, 'move');
    await sleep(100);
    ctx.overlay.endDrag();
    check('a pinned overlay cannot be dragged', JSON.stringify(before) === JSON.stringify(w2.getBounds()));
    rt.settings.update({ overlay: { pinned: false, visible: false } });
    check('hiding the overlay closes its window', ctx.overlay.allWindows().length === 0);
    rt.settings.update({ overlay: { visible: true } });
    check('showing the overlay again recreates it', await waitFor(() => ctx.overlay.allWindows().length === 1));

    // 8. A sandboxed page really cannot reach Node
    const w3 = ctx.overlay.allWindows()[0];
    await waitFor(async () => (await w3.webContents.executeJavaScript('typeof window.thronebound')) === 'object');
    const nodeLeak = await w3.webContents.executeJavaScript('typeof require + typeof process');
    check('renderer has no direct Node access', nodeLeak === 'undefinedundefined', String(nodeLeak));
    // Glow regression guard: record (THRONEBOUND_GLOW_RECORD=file) or compare with the stored fingerprint.
    {
      const fs = await import('node:fs');
      const path = await import('node:path');
      const fixture = path.join(app.getAppPath(), 'tests', 'fixtures', 'glow-fingerprint.json');
      const gwin = ctx.overlay.allWindows()[0];
      const gp = rt.service.list().find((c) => c.title === 'Final Deadline')!;
      rt.db.prepare('UPDATE countdowns SET reached_at = NULL WHERE id = ?').run(gp.id);
      const fp = await collectGlowFingerprint(gwin, rt);
      if (process.env.THRONEBOUND_GLOW_RECORD) {
        fs.writeFileSync(process.env.THRONEBOUND_GLOW_RECORD, JSON.stringify(fp, null, 2));
        check('glow fingerprint recorded', true);
      } else if (fs.existsSync(fixture)) {
        const want = JSON.parse(fs.readFileSync(fixture, 'utf8')) as Record<string, unknown>;
        for (const name of Object.keys(want)) {
          check(`protected glow unchanged: ${name}`, JSON.stringify(fp[name]) === JSON.stringify(want[name]), JSON.stringify({ got: fp[name], want: want[name] }));
        }
      }
    }

    // Moving and resizing persist exactly. (A headless test cannot move the mouse, so the
    // window bounds are set directly between beginDrag and endDrag, which is what the
    // pointer-driven timer does on a real desktop.)
    {
      rt.settings.update({ overlay: { pinned: false, clickThrough: false, anchor: 'top-right', marginX: 24, marginY: 24, width: 360, height: 128, allMonitors: false, monitor: 'primary' } });
      await sleep(400);
      const dw = ctx.overlay.allWindows()[0];
      const wa = screen.getDisplayMatching(dw.getBounds()).workArea;
      ctx.overlay.beginDrag(dw, 'move');
      dw.setBounds({ x: wa.x + 200, y: wa.y + 150, width: dw.getBounds().width, height: dw.getBounds().height });
      ctx.overlay.endDrag();
      const moved = rt.settings.get().overlay;
      check('moving the widget saves its position', moved.marginX === wa.width - 200 - 360 && moved.marginY === 150, JSON.stringify(moved));
      ctx.overlay.beginDrag(dw, 'resize');
      dw.setBounds({ ...dw.getBounds(), width: 520, height: 150 });
      ctx.overlay.endDrag();
      const resized = rt.settings.get().overlay;
      check('resizing the widget saves its size', resized.width === 520 && resized.height === 150, JSON.stringify(resized));
      rt = ctx.restart();
      await sleep(900);
      const back = ctx.overlay.allWindows()[0].getBounds();
      check('position and size are restored after a restart', back.width === 520 && back.height === 150 && back.y === wa.y + 150, JSON.stringify(back));
      rt.settings.update({ overlay: { marginX: 24, marginY: 24, width: 360, height: 128 } });
      await sleep(400);
    }

    // Stage 3 end to end through the real IPC bridge and the real clock
    {
      const bridge = ctx.overlay.allWindows()[0];
      const call = (js: string): Promise<any> => bridge.webContents.executeJavaScript(js);
      const first = await call(`window.thronebound.tasks.create({title:'First step'})`);
      await call(`window.thronebound.tasks.complete('${first.value.id}')`);
      const doomedRes = await call(`window.thronebound.tasks.create({title:'Passport application',dueDate:'2027-06-01',dueTime:'09:00',dueTimeZone:'UTC',consequenceMode:'normal',graceMs:0})`);
      check('create a task with a deadline and consequence over IPC', doomedRes.ok === true && doomedRes.value.dueTimestamp === Date.parse('2027-06-01T09:00:00Z'));
      const badTask = await call(`window.thronebound.tasks.create({title:'x',consequenceMode:'strict'})`);
      check('a consequence without a deadline is rejected', badTask.ok === false);
      let deathsSeen = 0;
      const offDeath = rt.tasks.onConsequence(() => deathsSeen++);
      rt.db.prepare('UPDATE tasks SET due_ts = ? WHERE id = ?').run(Date.now() + 2500, doomedRes.value.id);
      rt.clock.poke();
      check('a missed task deadline causes exactly one fall', await waitFor(() => deathsSeen === 1, 6000));
      await sleep(600);
      rt.clock.handleResume();
      check('the fall is not repeated after resume', deathsSeen === 1);
      const st1 = await call('window.thronebound.getState()');
      check('state shows the fall, respawn checkpoint and untouched tasks', st1.character.pendingEvents.length === 1 && st1.character.pendingEvents[0].respawnCheckpointTitle === 'First step' && st1.tasks.length === 2 && st1.tasks.filter((t: any) => t.completedAt).length === 1, JSON.stringify(st1.character));
      offDeath();
      rt = ctx.restart();
      let again = 0;
      const offAgain = rt.tasks.onConsequence(() => again++);
      await sleep(1500);
      check('restarting after a missed deadline does not repeat the fall', again === 0 && rt.tasks.character().deathsTotal === 1);
      check('the unseen fall is still waiting to be shown after a restart', rt.tasks.character().pendingEvents.length === 1);
      rt.tasks.acknowledge(rt.tasks.character().pendingEvents.map((e) => e.id));
      rt = ctx.restart();
      check('an acknowledged fall never returns', rt.tasks.character().pendingEvents.length === 0 && rt.tasks.character().deathsTotal === 1);
      offAgain();

      // Themes are saved, survive a restart, and never touch the protected glow settings
      const before = JSON.stringify(rt.settings.get().overlay);
      rt.settings.update({ app: { themeId: 'crimson-oath' } });
      rt = ctx.restart();
      check('the chosen theme survives a restart', rt.settings.get().app.themeId === 'crimson-oath');
      check('changing the theme leaves every overlay and glow setting untouched', JSON.stringify(rt.settings.get().overlay) === before);
      rt.settings.update({ app: { themeId: 'obsidian-gilded' } });

      // Overlay additions: target date line and panel-only transparency
      const ow = ctx.overlay.allWindows()[0];
      await waitFor(async () => (await ow.webContents.executeJavaScript('typeof window.thronebound')) === 'object');
      rt.db.prepare('UPDATE countdowns SET target_ts = ?, reached_at = NULL WHERE title = ?').run(Date.parse('2027-12-31T23:59:00Z'), 'Final Deadline');
      rt.settings.update({ overlay: { height: 128, layout: 'blocks', showTargetDate: true }, app: { dateFormat: 'dmy', timeFormat: '24' } });
      await sleep(900);
      const t2 = (await ow.webContents.executeJavaScript('document.body.innerText')) as string;
      check('overlay shows the target date under the time', /until 31\/12\/2027 23:59/.test(t2), t2.replace(/\s+/g, ' '));
      const shadowBefore = await ow.webContents.executeJavaScript(`getComputedStyle(document.querySelector('.widget')).boxShadow`);
      const bgBefore = await ow.webContents.executeJavaScript(`getComputedStyle(document.querySelector('.widget')).backgroundImage`);
      rt.settings.update({ overlay: { panelOpacity: 0.3 } });
      await sleep(500);
      const shadowAfter = await ow.webContents.executeJavaScript(`getComputedStyle(document.querySelector('.widget')).boxShadow`);
      const bgAfter = await ow.webContents.executeJavaScript(`getComputedStyle(document.querySelector('.widget')).backgroundImage`);
      check('panel transparency changes only the background, never the glow', bgBefore !== bgAfter && shadowBefore === shadowAfter);
      rt.settings.update({ overlay: { panelOpacity: 1 } });
    }

    if (part === 'all') await runUiTests({ getRuntime: ctx.getRuntime, restart: ctx.restart, showMainWindow: ctx.showMainWindow, mainWindow: ctx.mainWindow, check });
    rt = ctx.getRuntime();
    ctx.mainWindow()?.hide();

    // Optional screenshots for visual review: THRONEBOUND_SCREENSHOTS=/some/dir
    const shotDir = process.env.THRONEBOUND_SCREENSHOTS;
    if (shotDir) {
      const fs = await import('node:fs');
      fs.mkdirSync(shotDir, { recursive: true });
      const snap = async (w: BrowserWindow, name: string): Promise<void> => fs.writeFileSync(`${shotDir}/${name}.png`, (await w.webContents.capturePage()).toPNG());
      rt.db.prepare('UPDATE countdowns SET target_ts = ? WHERE title = ?').run(Date.parse('2027-12-31T23:59:00Z'), 'Final Deadline');
      rt.clock.poke();
      const layouts = ['blocks', 'inline', 'compact'] as const;
      for (const layout of layouts) {
        rt.settings.update({ overlay: { layout, width: layout === 'inline' ? 620 : 360 } });
        await sleep(700);
        await snap(ctx.overlay.allWindows()[0], `overlay-${layout}`);
      }
      for (const [name, ms] of [['week', 5 * 86400000], ['hour', 40 * 60000], ['critical', 5 * 60000]] as const) {
        rt.db.prepare('UPDATE countdowns SET target_ts = ? WHERE id = ?').run(Date.now() + ms, rt.service.list().find((c) => c.title === 'Final Deadline')!.id);
        rt.settings.update({ overlay: { layout: 'blocks', width: 360 } });
        rt.clock.poke();
        await sleep(900);
        await snap(ctx.overlay.allWindows()[0], `overlay-${name}`);
      }
      rt.db.prepare('UPDATE countdowns SET target_ts = ? WHERE id = ?').run(Date.parse('2027-12-31T23:59:00Z'), rt.service.list().find((c) => c.title === 'Final Deadline')!.id);
      rt.service.create({ title: 'Passport appointment', localDate: '2027-03-02', localTime: '09:30' });
      ctx.showMainWindow();
      await waitFor(() => ctx.mainWindow() !== null);
      await sleep(1200);
      await snap(ctx.mainWindow()!, 'main-countdowns');
      const mw = ctx.mainWindow()!;
      const click = (label: string): Promise<unknown> => mw.webContents.executeJavaScript(`[...document.querySelectorAll('.navbtn')].find((b) => b.textContent.includes('${label}')).click()`);
      const mk = (input: object): string => { const r = rt.tasks.create(input as never); if (!r.ok) throw new Error(JSON.stringify(r.errors)); return r.value.id; };
      const day = (n: number): string => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
      mk({ title: 'Book appointment', dueDate: day(2), dueTime: '10:00', dueTimeZone: 'UTC', consequenceMode: 'strict', graceMs: 900000, priority: 'high' });
      mk({ title: 'Gather required documents', dueDate: day(1), dueTime: '23:30', dueTimeZone: 'UTC', consequenceMode: 'normal', priority: 'urgent', description: 'Birth certificate, proof of address and two photographs.' });
      mk({ title: 'Research universities' });
      const late = mk({ title: 'Submit application form', dueDate: day(3), dueTime: '12:00', dueTimeZone: 'UTC' });
      rt.db.prepare('UPDATE tasks SET due_ts = ? WHERE id = ?').run(Date.now() - 3 * 3600000, late);
      // A realistic spread of history and a nested checklist, for the Home and Tasks screenshots only.
      {
        const id = (r: ReturnType<typeof rt.tasks.create>): string => { if (!r.ok) throw new Error(JSON.stringify(r.errors)); return r.value.id; };
        const root = id(rt.tasks.create({ title: 'ABROAD', description: 'Prepare everything necessary to study abroad.' }));
        const groups: Array<[string, string[], number]> = [['PASSPORT', ['Application form', 'Required documents', 'Appointment'], 2], ['UNIVERSITY APPLICATIONS', ['Research universities', 'Prepare applications', 'Submit documents'], 1], ['FINANCES', ['Research scholarships', 'Prepare budget', 'Collect bank statements'], 0]];
        const doneIds: string[] = [];
        for (const [name, kids, done] of groups) {
          const g = id(rt.tasks.create({ title: name, parentId: root }));
          kids.forEach((k, i) => { const c = id(rt.tasks.create({ title: k, parentId: g })); if (i < done) doneIds.push(c); });
        }
        for (let i = 0; i < 9; i++) doneIds.push(mk({ title: `Errand ${i + 1}` }));
        const ago = [0, 1, 1, 2, 4, 4, 4, 6, 9, 12, 16, 23];
        doneIds.forEach((d, i) => { rt.tasks.complete(d); rt.db.prepare('UPDATE tasks SET completed_at = ? WHERE id = ?').run(Date.now() - (ago[i % ago.length]) * 86400000, d); });
        rt.settings.update({ app: { characterSkinId: 'wayfarer' } });
      }
      await sleep(400);
      mw.setSize(1280, 820);
      await click('Home');
      await sleep(900);
      await snap(mw, 'home-wide');
      await mw.webContents.executeJavaScript(`document.querySelector('.page').scrollTop = 620`);
      await sleep(400);
      await snap(mw, 'home-wide-lower');
      await mw.webContents.executeJavaScript(`document.querySelector('.page').scrollTop = 0; [...document.querySelectorAll('.charpanel button')].find((b) => b.textContent.includes('Customize')).click()`);
      await sleep(600);
      await snap(mw, 'home-skins');
      mw.setSize(920, 700);
      await sleep(900);
      await snap(mw, 'home-narrow');
      mw.setSize(1280, 820);
      await click('Tasks');
      await sleep(700);
      await snap(mw, 'tasks-checklist');
      await mw.webContents.executeJavaScript(`[...document.querySelectorAll('.trow')].find((r) => r.querySelector('.ttitle').textContent === 'ABROAD')?.scrollIntoView({ block: 'start' })`);
      await sleep(500);
      await snap(mw, 'tasks-abroad');
      await mw.webContents.executeJavaScript(`document.querySelectorAll('.tbody')[1].click()`);
      await sleep(700);
      await snap(mw, 'tasks-obsidian');
      for (const t of ['crimson-oath', 'frostbound', 'arcane-violet', 'emerald-keep', 'ivory-parchment', 'midnight-azure']) {
        rt.settings.update({ app: { themeId: t } });
        await sleep(500);
        await snap(mw, `tasks-${t}`);
      }
      rt.settings.update({ app: { themeId: 'obsidian-gilded' } });
      await click('Settings');
      await sleep(700);
      await snap(mw, 'settings-themes');
      await click('Desktop widget');
      await sleep(600);
      await snap(mw, 'widget-page');
      await click('Tasks');
      for (const mode of ['normal', 'strict'] as const) {
        const id = mk({ title: mode === 'strict' ? 'Renew passport' : 'Pay the fee', dueDate: day(1), dueTime: '12:00', dueTimeZone: 'UTC', consequenceMode: mode });
        rt.db.prepare('UPDATE tasks SET due_ts = ? WHERE id = ?').run(Date.now() + 1500, id);
        rt.clock.poke();
        await sleep(mode === 'strict' ? 5200 : 3200);
        await snap(mw, `death-${mode}`);
        rt.tasks.acknowledge(rt.tasks.character().pendingEvents.map((e) => e.id));
        await sleep(300);
      }
      mw.hide();
    }

  } catch (err) {
    if (err !== DONE) check('self test ran without throwing', false, err instanceof Error ? err.stack : String(err));
  }

  const failed = results.filter((r) => !r.ok);
  for (const r of results) process.stdout.write(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.ok || !r.detail ? '' : `\n      ${r.detail}`}\n`);
  process.stdout.write(`\nSELFTEST ${failed.length === 0 ? 'PASSED' : 'FAILED'} (${results.length - failed.length}/${results.length})\n`);
  app.exit(failed.length === 0 ? 0 : 1);
}
