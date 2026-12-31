/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Drives the real main window the way a person does: genuine mouse clicks and
 * typing through Chromium's input pipeline. Before every click it checks that the
 * control is actually visible and not covered by something else, so a button that
 * exists in the code but cannot be reached in the running app fails the test.
 */
import type { BrowserWindow } from 'electron';
import { completionSplit } from '../core/stats';
import type { Runtime } from './runtime';

interface Ctx {
  getRuntime: () => Runtime;
  restart: () => Runtime;
  showMainWindow: () => void;
  mainWindow: () => BrowserWindow | null;
  check: (name: string, ok: boolean, detail?: string) => void;
}

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

export async function runUiTests(ctx: Ctx): Promise<void> {
  const { check } = ctx;
  const shotDir = process.env.THRONEBOUND_SCREENSHOTS;
  const snap = async (name: string): Promise<void> => {
    const w = ctx.mainWindow();
    if (!shotDir || !w) return;
    const fs = await import('node:fs');
    fs.mkdirSync(shotDir, { recursive: true });
    await sleep(350);
    fs.writeFileSync(`${shotDir}/${name}.png`, (await w.webContents.capturePage()).toPNG());
  };
  let rt = ctx.getRuntime();
  ctx.showMainWindow();
  for (let i = 0; i < 50 && !ctx.mainWindow(); i++) await sleep(100);
  const win = ctx.mainWindow()!;
  win.setSize(1280, 820);
  const wc = win.webContents;
  const js = <T = any>(code: string): Promise<T> => wc.executeJavaScript(code) as Promise<T>;

  const until = async (code: string, ms = 5000): Promise<boolean> => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      if (await js(`Boolean(${code})`)) return true;
      await sleep(100);
    }
    return false;
  };

  /** JS expression finding one element: a selector, optionally narrowed by exact/contained text. */
  const find = (selector: string, text?: string): string =>
    text === undefined
      ? `document.querySelector(${JSON.stringify(selector)})`
      : `[...document.querySelectorAll(${JSON.stringify(selector)})].find((e) => e.textContent.trim().includes(${JSON.stringify(text)}))`;

  /** Click like a user. Returns false (and records why) if the control cannot really be clicked. */
  const click = async (expr: string, label: string): Promise<boolean> => {
    if (!(await until(expr))) {
      check(`can reach: ${label}`, false, 'element not found');
      return false;
    }
    const p = await js<{ x: number; y: number; hit: boolean; by: string }>(`(() => {
      const el = ${expr};
      el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
      const r = el.getBoundingClientRect();
      const x = r.left + r.width / 2, y = r.top + r.height / 2;
      const at = document.elementFromPoint(x, y);
      return { x, y, hit: r.width > 0 && r.height > 0 && !!at && (el === at || el.contains(at)), by: at ? at.className + '' : 'nothing' };
    })()`);
    if (!p.hit) {
      check(`can reach: ${label}`, false, `covered by ${p.by}`);
      return false;
    }
    const at = { x: Math.round(p.x), y: Math.round(p.y), button: 'left' as const, clickCount: 1 };
    wc.sendInputEvent({ type: 'mouseDown', ...at });
    wc.sendInputEvent({ type: 'mouseUp', ...at });
    await sleep(250);
    return true;
  };

  const type = async (expr: string, text: string, label: string): Promise<void> => {
    await click(expr, label);
    await js(`${expr}.select()`);
    await wc.insertText(text);
    await sleep(100);
  };
  const press = async (key: string): Promise<void> => {
    wc.sendInputEvent({ type: 'keyDown', keyCode: key });
    if (key === 'Return') wc.sendInputEvent({ type: 'char', keyCode: '\r' });
    wc.sendInputEvent({ type: 'keyUp', keyCode: key });
    await sleep(350);
  };
  const row = (title: string): string => `[...document.querySelectorAll('.trow')].find((r) => r.querySelector('.ttitle').textContent === ${JSON.stringify(title)})`;
  const inRow = (title: string, sel: string): string => `(${row(title)})?.querySelector(${JSON.stringify(sel)})`;
  const rowText = (title: string): Promise<string> => js(`(${row(title)})?.innerText ?? ''`);
  const byTitle = (title: string) => rt.tasks.list().find((t) => t.title === title);

  // Start from a known, empty task list.
  rt.db.exec('DELETE FROM tasks');
  rt.settings.update({ app: { themeId: 'obsidian-gilded', reducedMotion: 'on' } });
  wc.reload();
  await sleep(1200);

  // --- navigation -------------------------------------------------------
  check('Home is the first page shown', await until(`document.querySelector('.home')`));
  const nav = await js<string[]>(`[...document.querySelectorAll('.side .navbtn')].map((b) => b.textContent.replace(/[0-9]+$/, '').trim())`);
  check('sidebar order: Home, Countdowns, Tasks, Routines, Journey, Desktop widget, Workshop, Settings; no Backups item', JSON.stringify(nav) === JSON.stringify(['Home', 'Countdowns', 'Tasks', 'Routines', 'Journey', 'Desktop widget', 'Workshop', 'Settings']), JSON.stringify(nav));
  check('Settings is pinned to the bottom of the sidebar', await js(`(() => { const s = document.querySelector('.side'); const last = s.lastElementChild; return last.textContent.includes('Settings') && s.getBoundingClientRect().bottom - last.getBoundingClientRect().bottom < 40; })()`));
  check('the empty dashboard shows no invented numbers', await js(`document.querySelector('.chart-empty') !== null && document.querySelectorAll('.stat-value')[1].textContent === '0'`));

  // --- creating tasks ---------------------------------------------------
  await click(find('.side .navbtn', 'Tasks'), 'Tasks in the sidebar');
  for (const title of ['Alpha', 'Beta', 'Gamma']) {
    await type(`document.querySelector('.quickadd input')`, title, 'quick add field');
    await press('Return');
  }
  check('quick add creates several tasks in a row', await until(`document.querySelectorAll('.trow').length === 3`), String(rt.tasks.list().length));

  await click(find('.pagehead button', 'New task'), 'New task button');
  await type(`document.querySelector('.formpage input')`, 'Delta', 'title field');
  await click(find('.formpage button', 'Create and add another'), 'Create and add another');
  check('"Create and add another" keeps a fresh form open', await until(`document.querySelector('.formpage input')?.value === ''`) && Boolean(byTitle('Delta')));
  await type(`document.querySelector('.formpage input')`, 'Epsilon', 'title field (second)');
  await click(find('.formpage button[type=submit]', 'Create task'), 'Create task');
  check('after saving you are back on the list with every task', await until(`document.querySelectorAll('.trow').length === 5 && !document.querySelector('.formpage')`));
  check('New task is still available afterwards', await click(find('.pagehead button', 'New task'), 'New task again') && (await until(`document.querySelector('.formpage')`)));
  await click(find('.formpage button', 'Cancel'), 'Cancel');

  // --- subtasks, checkboxes, progress ----------------------------------
  await click(inRow('Alpha', '.tactions button[aria-label^="Add a subtask"]'), 'add subtask on Alpha');
  for (const title of ['Alpha one', 'Alpha two']) {
    await type(`document.querySelector('.inline-add input')`, title, 'subtask field');
    await press('Return');
  }
  await click(find('.inline-add button', 'Done'), 'Done adding subtasks');
  check('subtasks appear under their parent with group progress', byTitle('Alpha one')?.parentId === byTitle('Alpha')!.id && (await rowText('Alpha')).includes('0 / 2 completed'), await rowText('Alpha'));

  await click(inRow('Alpha one', '.cbx'), 'checkbox on Alpha one');
  check('ticking a subtask updates the parent: 1 / 2 and a partial checkbox', (await rowText('Alpha')).includes('1 / 2 completed') && (await js(`${inRow('Alpha', '.cbx')}.getAttribute('aria-checked') === 'mixed'`)));
  await click(find('.banner .linkbtn', 'Undo'), 'Undo');
  check('Undo reverses the completion', byTitle('Alpha one')!.completedAt === null && (await rowText('Alpha')).includes('0 / 2 completed'));

  await click(inRow('Alpha', '.twisty'), 'collapse Alpha');
  check('a group can be collapsed and expanded', (await until(`!(${row('Alpha one')})`)) && (await click(inRow('Alpha', '.twisty'), 'expand Alpha')) && (await until(row('Alpha one'))));

  await click(inRow('Alpha one', '.cbx'), 'tick Alpha one again');
  check('a ticked subtask stays in its list, checked, while the group is open', await js(`${inRow('Alpha one', '.cbx')}?.getAttribute('aria-checked') === 'true'`));
  await click(inRow('Alpha one', '.cbx'), 'untick Alpha one in place');
  check('it can be unticked right there', byTitle('Alpha one')!.completedAt === null);

  await click(inRow('Beta', '.cbx'), 'checkbox on a task without deadline');
  check('a task without a deadline can be completed and leaves the Open view', byTitle('Beta')!.completedAt !== null && (await until(`!(${row('Beta')})`)));
  await click(find('.segmented .seg', 'Completed'), 'Completed filter');
  check('completed tasks are listed separately with their completion time', /Completed/.test(await rowText('Beta')), await rowText('Beta'));
  await click(inRow('Beta', '.cbx'), 'reopen from Completed');
  check('a completed task can be reopened', byTitle('Beta')!.completedAt === null);
  await click(find('.segmented .seg', 'Open'), 'Open filter');

  // --- overdue ----------------------------------------------------------
  const made = rt.tasks.create({ title: 'Passport', dueDate: '2030-01-01', dueTime: '10:00', consequenceMode: 'visual' });
  if (!made.ok) throw new Error(JSON.stringify(made.errors));
  rt.db.prepare('UPDATE tasks SET due_ts = ?, original_due_ts = ? WHERE id = ?').run(Date.now() - 3 * 3600_000, Date.now() - 3 * 3600_000, made.value.id);
  rt.clock.poke();
  await sleep(500);
  rt.settings.update({}); // push the changed state to the window
  if (await until(`document.querySelector('.death button:not([disabled])')`)) await click(`document.querySelector('.death button')`, 'Continue after the fall');
  // The window's clock ticks once a second, so "3h" may still read "2h 59m" for a moment. Both are correct.
  const overdueRow = (await rowText('Passport')).replace(/\s+/g, ' ');
  check('an overdue task stays visible in the default view, marked overdue', /Overdue by (2h 59m|3h)/.test(overdueRow), overdueRow);
  await click(inRow('Passport', '.tbody'), 'open overdue task');
  check('its detail shows how late it is and offers retry', (await js(`document.querySelector('.tdetail')?.innerText.includes('HOW LATE') || document.querySelector('.tdetail')?.innerText.includes('How late')`)) && (await until(find('.tdetail button', 'Reschedule / retry'))));
  await click(find('.tdetail button', 'Reschedule / retry'), 'Reschedule / retry');
  await click(find('.formpage button[type=submit]', 'Retry task'), 'Retry task');
  const retried = byTitle('Passport')!;
  check('rescheduling an overdue task gives it a future deadline and remembers the original', retried.dueTimestamp! > Date.now() && retried.originalDueTimestamp! < Date.now(), JSON.stringify(retried));

  rt.db.prepare('UPDATE tasks SET due_ts = ? WHERE id = ?').run(Date.now() - 3600_000, retried.id);
  rt.settings.update({});
  await sleep(500);
  if (await until(`document.querySelector('.death button:not([disabled])')`, 2000)) await click(`document.querySelector('.death button')`, 'Continue after the fall');
  await click(inRow('Passport', '.cbx'), 'complete an overdue task');
  await click(find('.segmented .seg', 'Completed'), 'Completed filter');
  check('completing an overdue task records it as completed late', /Completed late/.test(await rowText('Passport')), await rowText('Passport'));
  await click(find('.segmented .seg', 'Open'), 'Open filter');

  // --- drag and drop ----------------------------------------------------
  const drag = (from: string, to: string, zone: number): Promise<unknown> =>
    js(`(async () => {
      const src = ${row(from)}, dst = () => ${row(to)};
      const data = new DataTransfer();
      const fire = (el, type, y) => el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: data, clientY: y }));
      const frame = () => new Promise((r) => setTimeout(r, 80));
      fire(src, 'dragstart', 0); await frame();
      const r = dst().getBoundingClientRect(); const y = r.top + r.height * ${zone};
      fire(dst(), 'dragover', y); await frame();
      fire(dst(), 'drop', y); await frame();
      fire(src, 'dragend', 0);
    })()`);
  await drag('Gamma', 'Alpha', 0.5);
  await sleep(500);
  check('dragging onto the middle of a task makes it a subtask', byTitle('Gamma')!.parentId === byTitle('Alpha')!.id);
  await drag('Epsilon', 'Alpha', 0.05);
  await sleep(500);
  check('dragging above a task reorders it', byTitle('Epsilon')!.parentId === null && byTitle('Epsilon')!.sortOrder < byTitle('Alpha')!.sortOrder);

  // --- Home reflects real data and stays in sync ------------------------
  await click(find('.side .navbtn', 'Home'), 'Home');
  const stat = (i: number): Promise<string> => js(`document.querySelectorAll('.stat-value')[${i}].textContent`);
  await sleep(400);
  const split = completionSplit(rt.tasks.list(), Date.now());
  check('dashboard counts equal the stored data', (await stat(1)) === String(split.completed) && (await stat(2)) === String(split.remaining + split.overdue) && (await stat(3)) === String(split.overdue), JSON.stringify([await stat(1), await stat(2), await stat(3), split]));
  check('the weekly graph uses real completion history (one bar with the completed task today)', (await js(`document.querySelector('.bar-today')?.getAttribute('height') > 0`)) && (await js(`[...document.querySelectorAll('.bar:not(.bar-today)')].every((b) => Number(b.getAttribute('height')) === 0)`)));
  const before = Number(await stat(1));
  await type(`document.querySelector('.quickadd input')`, 'From home', 'Home quick add');
  await press('Return');
  check('a task can be added from Home', Boolean(byTitle('From home')));
  rt.tasks.complete(byTitle('From home')!.id);
  await sleep(500);
  check('the dashboard updates as soon as tasks change', Number(await stat(1)) === before + 1);
  check('the Home header has no Add task or All tasks buttons', await js(`![...document.querySelectorAll('.pagehead button')].some((b) => /Add task|All tasks/.test(b.textContent))`));

  // --- character skin ----------------------------------------------------
  await click(find('.side .navbtn', 'Home'), 'Home');
  await click(find('.charpanel button', 'Customize'), 'Customize character');
  await click(find('.skincard', 'Frost Warden'), 'Frost Warden skin');
  check('choosing a skin changes the preview and is saved', rt.settings.get().app.characterSkinId === 'frost-warden' && (await js(`document.querySelector('.stage .fig').getAttribute('aria-label') === 'Frost Warden character'`)));
  check('the character panel shows the real checkpoint', await js(`document.querySelector('.charfacts dd').innerText.includes(${JSON.stringify(rt.tasks.character().location!.title)})`));

  // --- backups inside Settings -------------------------------------------
  await click(find('.side .navbtn', 'Settings'), 'Settings');
  check('Settings has a Data & backups section', await until(`document.querySelector('#data-backups')`));
  const count = (): Promise<number> => js(`document.querySelectorAll('#data-backups .row-item').length`);
  const had = await count();
  await click(find('#data-backups button', 'Create a backup now'), 'Create a backup now');
  await sleep(600);
  check('a manual backup can be made from Settings', (await count()) === had + 1);
  check('export, import and folder buttons are present and reachable', (await until(find('#data-backups button', 'Export data'))) && (await until(find('#data-backups button', 'Import data'))) && (await until(find('#data-backups button', 'Open backup folder'))));

  // --- persistence ----------------------------------------------------------
  const snapshot = JSON.stringify(rt.tasks.list());
  rt = ctx.restart();
  check('every task, subtask and completion survives a restart', JSON.stringify(rt.tasks.list()) === snapshot && rt.settings.get().app.characterSkinId === 'frost-warden');

  // --- no page may scroll sideways, at the default or the smallest window size
  for (const [w, h] of [[1280, 820], [880, 560]] as const) {
    win.setSize(w, h);
    for (const name of ['Home', 'Countdowns', 'Tasks', 'Routines', 'Desktop widget', 'Workshop', 'Settings']) {
      await click(find('.side .navbtn', name), name);
      await sleep(250);
      const over = await js<number>(`document.querySelector('.page').scrollWidth - document.querySelector('.page').clientWidth`);
      check(`${name} does not scroll sideways at ${w}x${h}`, over <= 0, `${over}px too wide`);
    }
  }
  win.setSize(1280, 820);

  // --- calendar and time picker -------------------------------------------
  rt.settings.update({ app: { dateFormat: 'dmy', timeFormat: '12', reducedMotion: 'on' } });
  wc.reload();
  await sleep(1200);
  const dateInput = `document.querySelectorAll('.picker input')[0]`;
  const timeInput = `document.querySelectorAll('.picker input')[1]`;
  const value = (e: string): Promise<string> => js(`${e}.value`);
  const onScreen = (): Promise<boolean> => js(`(() => { const r = document.querySelector('.popover').getBoundingClientRect(); return r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth; })()`);
  await click(find('.side .navbtn', 'Countdowns'), 'Countdowns');
  await click(find('.pagehead button', 'New countdown'), 'New countdown');
  check('no browser date or time inputs remain', await js(`document.querySelectorAll('input[type=date], input[type=time]').length === 0`));
  await type(`document.querySelector('.formpage input')`, 'Picker test', 'title');
  await type(dateInput, '28/02/2028', 'date field');
  await click(`document.querySelectorAll('.picker-btn')[0]`, 'open calendar');
  check('the calendar opens fully on screen', (await until(`document.querySelector('.cal')`)) && (await onScreen()));
  rt.settings.update({ app: { themeId: 'crimson-oath' } });
  await snap('ui-calendar');
  await press('Right');
  await press('Return');
  check('keyboard: Right + Enter picks the next day, including 29 February', (await value(dateInput)) === '29/02/2028', await value(dateInput));
  await click(`document.querySelectorAll('.picker-btn')[0]`, 'open calendar again');
  await click(find('.cal-nav.next'.trim()), 'next month');
  await click(`document.querySelector('.cal-day[data-day="2028-03-15"]')`, 'pick 15 March');
  check('clicking a day fills the field in DD/MM/YYYY', (await value(dateInput)) === '15/03/2028', await value(dateInput));
  await click(`document.querySelectorAll('.picker-btn')[0]`, 'open calendar');
  await press('Escape');
  check('Escape closes the calendar', await until(`!document.querySelector('.popover')`));
  await click(`document.querySelectorAll('.picker-btn')[1]`, 'open time picker');
  await click(`[...document.querySelectorAll('.clock-col')[0].children].find((e) => e.textContent === '7')`, 'hour 7');
  await click(`[...document.querySelectorAll('.clock-col')[1].children].find((e) => e.textContent === '45')`, 'minute 45');
  await click(`[...document.querySelectorAll('.clock-col')[2].children].find((e) => e.textContent === 'PM')`, 'PM');
  await snap('ui-clock');
  check('the time picker sets 12-hour time', (await value(timeInput)) === '7:45 PM', await value(timeInput));
  await click(find('.clock-done'), 'Done');
  await click(find('.formpage button[type=submit]', 'Create countdown'), 'Create countdown');
  const made2 = rt.service.list().find((c) => c.title === 'Picker test');
  check('the countdown is stored as ISO date and 24-hour time', made2?.localDate === '2028-03-15' && made2.localTime === '19:45', JSON.stringify(made2));
  await click(`[...document.querySelectorAll('.row-item, .hero')].find((e) => e.textContent.includes('Picker test')).querySelector('[aria-label^="Edit"]')`, 'edit countdown');
  await type(timeInput, '8:15 am', 'typed time');
  await click(find('.formpage button[type=submit]', 'Save changes'), 'Save changes');
  check('editing with a typed time updates the stored target, same day', rt.service.list().find((c) => c.title === 'Picker test')?.localTime === '08:15' && rt.service.list().find((c) => c.title === 'Picker test')?.localDate === '2028-03-15');
  await click(find('.pagehead button', 'New countdown'), 'New countdown');
  const count0 = rt.service.list().length;
  await click(find('.shortcuts .chip', 'Tomorrow evening'), 'Tomorrow evening shortcut');
  check('a shortcut fills the fields without creating anything', (await value(timeInput)) === '6:00 PM' && (await value(dateInput)).length === 10 && rt.service.list().length === count0);
  await type(dateInput, '31/02/2028', 'impossible date');
  await type(`document.querySelector('.formpage input')`, 'Bad', 'title');
  await click(find('.formpage button[type=submit]', 'Create countdown'), 'Create with impossible date');
  check('an impossible date is refused with a message', rt.service.list().length === count0 && (await until(find('.field-error', 'real date'))));
  await click(find('.formpage button', 'Cancel'), 'Cancel');

  // --- permanent deletion from the task list ------------------------------
  await click(find('.side .navbtn', 'Tasks'), 'Tasks');
  await click(inRow('Delta', '.tbody'), 'open an active task');
  await click(find('.tdetail button', 'Delete permanently'), 'Delete permanently on an active task');
  check('deleting asks first', await until(find('.dialog', 'cannot be undone')));
  await click(find('.dialog button', 'Delete permanently'), 'confirm delete');
  check('the task and its records are gone', !byTitle('Delta') && (await until(`!(${row('Delta')})`)));

  // --- Asset Workshop -------------------------------------------------------
  await click(find('.side .navbtn', 'Workshop'), 'Workshop');
  await js(`(async () => {
    const cv = document.createElement('canvas'); cv.width = 128; cv.height = 32;
    const g = cv.getContext('2d'); ['#a22', '#2a2', '#22a', '#aa2'].forEach((c, i) => { g.fillStyle = c; g.fillRect(i * 32, 0, 32, 32); });
    const blob = await new Promise((r) => cv.toBlob(r, 'image/png'));
    const dt = new DataTransfer(); dt.items.add(new File([blob], 'Sprite hero.png', { type: 'image/png' }));
    const input = document.querySelector('input[aria-label="Import image file"]'); input.files = dt.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
  check('an image can be imported and previewed', await until(`document.querySelector('.asseteditor img.sprite') && document.querySelectorAll('.assetcard').length === 1`));
  await click(find('.asseteditor .check', 'sprite sheet'), 'sprite sheet');
  await snap('ui-workshop');
  await click(find('.asseteditor button', 'Use as my character'), 'Use as my character');
  const heroId = rt.settings.get().app.characterAssetId;
  check('the asset is saved and assigned as the character', Boolean(heroId));
  rt.settings.update({ app: { reducedMotion: 'off' } });
  await click(find('.side .navbtn', 'Home'), 'Home');
  check('Home shows the imported sprite', await until(`document.querySelector('.stage .sprite[data-frame]')`));
  check('the sprite sheet animates', await until(`Number(document.querySelector('.stage .sprite').getAttribute('data-frame')) > 0`, 3000));
  rt = ctx.restart();
  check('the asset and its assignment survive a restart', rt.settings.get().app.characterAssetId === heroId && (rt.db.prepare('SELECT COUNT(*) n FROM assets').get() as { n: number }).n === 1);
  await click(find('.side .navbtn', 'Workshop'), 'Workshop');
  await click(find('.assetcard', 'Sprite hero'), 'select asset');
  await click(find('.asseteditor button', 'Delete'), 'delete asset');
  await click(find('.dialog button', 'Delete permanently'), 'confirm');
  await sleep(500);
  check('deleting an assigned asset restores the drawn character', rt.settings.get().app.characterAssetId === null && (rt.db.prepare('SELECT COUNT(*) n FROM assets').get() as { n: number }).n === 0);
  rt.settings.update({ app: { reducedMotion: 'system', dateFormat: 'system', timeFormat: 'system' } });

  // ===== 0.5.0 ==============================================================
  const nav5 = (): Promise<string[]> => js(`[...document.querySelectorAll('.side .navbtn')].map((b) => b.textContent.replace(/[0-9]+$/, '').trim())`);
  const goTo = async (name: string): Promise<void> => void (await click(find('.side .navbtn', name), name));
  rt.settings.update({ app: { themeId: 'crimson-oath', reducedMotion: 'off', gameMode: true } });
  await goTo('Routines');
  await click(find('.pagehead button', 'New routine'), 'New routine');
  await type(`document.querySelector('.formpage input')`, 'Morning', 'routine name');
  await type(`document.querySelector('.step-row input')`, 'Wake up', 'step 1');
  await press('Return');
  await type(`document.querySelectorAll('.step-row input')[1]`, 'Exercise', 'step 2');
  await click(find('.formpage button[type=submit]', 'Create routine'), 'Create routine');
  check('a routine can be created', await until(`document.querySelectorAll('.routinecard').length === 1`));
  await click(find('.routinecard [aria-label^="Edit"]'), 'edit routine');
  await type(`document.querySelector('.formpage input')`, 'Morning routine', 'rename');
  await click(find('.formpage button[type=submit]', 'Save changes'), 'save routine');
  check('a routine can be edited', (await until(find('.routinecard h3', 'Morning routine'))));
  await click(find('.routinecard button', 'Enter portal'), 'Enter portal');
  check('a portal plays, then the environment shows its checklist', (await until(`document.querySelector('.arrival')`, 1000)) && (await until(`document.querySelector('.room .routine-list')`, 3000)));
  await click(`document.querySelectorAll('.routine-list .check input')[0]`, 'tick step 1');
  check('a tick is recorded', rt.routines.list()[0].today!.items.filter((i) => i.done).length === 1);
  await click(`document.querySelectorAll('.routine-list .check input')[1]`, 'tick step 2');
  check('completion feedback appears', await until(`document.querySelector('.room.is-complete .victory')`));
  await snap('v5-room');
  await click(find('.pagehead button', 'Return through the portal'), 'return');
  await click(find('.routinecard button', 'Enter portal'), 'enter again');
  check('progress is still there on re-entry', await until(`document.querySelectorAll('.routine-list .check input:checked').length === 2`, 3000));
  await click(find('.pagehead button', 'Return through the portal'), 'return');
  await click(find('.routinecard button', 'Pause'), 'Pause');
  check('pause', await until(find('.routinecard .badge', 'Paused')));
  await click(find('.routinecard button', 'Resume'), 'Resume');
  check('resume', rt.routines.list()[0].paused === false);

  // --- Game Mode -----------------------------------------------------------
  const stateBefore = JSON.stringify([rt.tasks.list(), rt.service.list(), rt.tasks.character().checkpointCount, rt.routines.list().map((r) => r.today)]);
  await goTo('Home');
  await click(find('.gamemode'), 'Game Mode toggle (off)');
  check('Game Mode off hides the Workshop and keeps the rest', JSON.stringify(await nav5()) === JSON.stringify(['Home', 'Countdowns', 'Tasks', 'Routines', 'Desktop widget', 'Settings']), JSON.stringify(await nav5()));
  check('the character stays, without journey statistics or pose controls', await js(`!!document.querySelector('.charpanel .stage .fig') && !document.querySelector('.charpanel .journey') && !document.querySelector('.charfacts') && !document.querySelector('.charpanel .segmented')`));
  await snap('v5-home-off');
  await goTo('Routines');
  await click(find('.routinecard button', 'Open checklist'), 'Open checklist');
  check('routines work without portals or environments', await js(`!!document.querySelector('.routine-list') && !document.querySelector('.scene') && !document.querySelector('.room')`));
  rt = ctx.restart();
  wc.reload();
  await sleep(1200);
  check('Game Mode off survives a restart', rt.settings.get().app.gameMode === false && (await until(`document.querySelector('.gamemode[aria-checked="false"]')`)));
  await click(find('.gamemode'), 'Game Mode toggle (on)');
  check('turning it on restores everything unchanged', (await nav5()).includes('Workshop') && JSON.stringify([rt.tasks.list(), rt.service.list(), rt.tasks.character().checkpointCount, rt.routines.list().map((r) => r.today)]) === stateBefore && (await until(`document.querySelector('.charpanel .journey')`)));

  // --- Home layout ---------------------------------------------------------
  for (const [w, h] of [[1366, 700], [1920, 1010]] as const) {
    win.setContentSize(w, h);
    await goTo('Home');
    await sleep(600);
    const m = await js<{ x: number; y: number; clipped: number }>(`(() => { const p = document.querySelector('.page'); const r = p.getBoundingClientRect(); return { x: p.scrollWidth - p.clientWidth, y: p.scrollHeight - p.clientHeight, clipped: [...p.querySelectorAll('.card')].filter((c) => c.scrollWidth > c.clientWidth + 1 && getComputedStyle(c).overflowX !== 'auto' || !c.closest('.home-panel:nth-child(2)') && c.getBoundingClientRect().right > r.right + 1).length }; })()`);
    process.stdout.write(`INFO  Home at ${w}x${h}: vertical overflow ${m.y}px, horizontal ${m.x}px, clipped cards ${m.clipped}\n`);
    check(`Home has no sideways overflow or clipped card at ${w}x${h}`, m.x <= 0 && m.clipped === 0, JSON.stringify(m));
    await snap(`v5-home-${w}`);
  }
  win.setContentSize(1280, 800);

  // --- delete routine -----------------------------------------------------
  await goTo('Routines');
  await click(find('.routinecard [aria-label^="Delete"]'), 'delete routine');
  await click(find('.dialog button', 'Delete permanently'), 'confirm');
  check('a routine and its records can be deleted', (await until(`document.querySelectorAll('.routinecard').length === 0`)) && (rt.db.prepare('SELECT COUNT(*) n FROM routine_runs').get() as { n: number }).n === 0);

  // --- theme studio --------------------------------------------------------
  const custom = () => rt.settings.get().app.customThemes;
  const bgVar = (): Promise<string> => js(`document.documentElement.style.getPropertyValue('--bg')`);
  await goTo('Settings');
  await click(find('.studio button', 'Create theme'), 'Create theme');
  await type(`document.querySelector('.studio-editor input')`, 'Night', 'theme name');
  await type(`document.querySelector('[aria-label="Main background hex"]')`, '#123456', 'background hex');
  check('live preview', (await bgVar()) === '#123456', await bgVar());
  await snap('v5-studio');
  await click(find('.studio button', 'Save and apply'), 'Save and apply');
  check('custom theme saved and applied', custom().length === 1 && rt.settings.get().app.themeId === custom()[0].id);
  rt = ctx.restart();
  wc.reload();
  await sleep(1200);
  check('custom theme survives a restart', (await bgVar()) === '#123456');
  await goTo('Settings');
  await click(find('.studio .row-item button', 'Duplicate'), 'Duplicate');
  await sleep(300);
  check('duplicate', custom().length === 2);
  await click(find('.studio .row-item button', 'Edit'), 'Edit theme');
  await type(`document.querySelector('.studio-editor input')`, 'Renamed', 'rename theme');
  await click(find('.studio button', 'Save and apply'), 'save rename');
  check('rename', custom().some((t) => t.name === 'Renamed'));
  await js(`(() => { const t = ${JSON.stringify(JSON.stringify({ ...custom()[0], name: 'Imported one' }))}; const dt = new DataTransfer(); dt.items.add(new File([t], 'a.json', { type: 'application/json' })); const i = document.querySelector('[aria-label="Import theme file"]'); i.files = dt.files; i.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await sleep(500);
  check('import', custom().some((t) => t.name === 'Imported one'));
  let downloaded = '';
  win.webContents.session.once('will-download', (e, item) => {
    downloaded = item.getFilename();
    e.preventDefault(); // no save dialog in the test
  });
  await click(find('.studio .row-item button', 'Export'), 'Export theme');
  await sleep(500);
  check('export produces a theme file', downloaded.endsWith('.thronebound-theme.json'), downloaded);
  for (let i = custom().length; i > 0; i--) {
    await click(find('.studio .row-item button', 'Delete'), 'delete theme');
    await click(find('.dialog button', 'Delete'), 'confirm');
    await sleep(300);
  }
  check('custom themes can be deleted, falling back to Crimson Oath', custom().length === 0 && rt.settings.get().app.themeId === 'crimson-oath');
  for (const t of ['obsidian-gilded', 'crimson-oath', 'frostbound', 'arcane-violet', 'emerald-keep', 'ivory-parchment', 'midnight-azure']) {
    rt.settings.update({ app: { themeId: t } });
    check(`built-in theme applies: ${t}`, await until(`document.documentElement.dataset.theme === '${t}'`));
  }
  rt.settings.update({ app: { themeId: 'crimson-oath', reducedMotion: 'system' } });

  // ===== 0.6.0 ==============================================================
  const hover = async (x: number, y: number): Promise<void> => { wc.sendInputEvent({ type: 'mouseMove', x: Math.round(x), y: Math.round(y) }); await sleep(350); };
  const rect = (e: string): Promise<{ left: number; right: number; top: number; height: number; width: number }> => js(`(() => { const r = ${e}.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, height: r.height, width: r.width }; })()`);
  const opacity = (side: string): Promise<string> => js(`getComputedStyle(document.querySelector('.home-pager .edge-handle.${side}')).opacity`);
  const hidden = (side: string): Promise<boolean> => js(`document.querySelector('.home-pager .edge-handle.${side}').hidden`);
  rt.settings.update({ app: { themeId: 'crimson-oath', reducedMotion: 'off', gameMode: true, characterSkinId: 'ember-knight', journeyLength: 20 } });
  win.setContentSize(1366, 720);
  await goTo('Home');
  await js(`document.activeElement?.blur()`);
  await hover(700, 5);
  check('side handles are hidden by default; none on the left at the start', (await opacity('right')) === '0' && (await hidden('left')));
  const pr = await rect(`document.querySelector('.home-pager')`);
  await hover(pr.right - 20, pr.top + Math.min(200, pr.height / 2));
  check('the right handle appears near the right edge', (await opacity('right')) === '1');
  await hover(pr.left + pr.width / 2, pr.top + 100);
  check('it hides again when the pointer leaves the edge', (await opacity('right')) === '0');
  await js(`document.querySelector('.home-pager .edge-handle.right').focus()`);
  await sleep(300);
  await press('Tab');
  await js(`document.querySelector('.home-pager .edge-handle.right').focus({ focusVisible: true })`);
  await sleep(300);
  check('keyboard focus reveals the handle', (await opacity('right')) === '1');
  await press('Return');
  await sleep(700);
  check('the handle moves to the second panel, and a left handle then exists', (await js(`document.querySelector('.home-pager .edge-scroll').scrollLeft > 300`)) && !(await hidden('left')));
  await snap('v6-home-2');
  await js(`document.querySelector('.home-pager .edge-scroll').scrollTo({ left: 0 })`);
  await sleep(400);
  await snap('v6-home-1');
  check('charts have real size', (await js(`document.querySelector('.home .chart').getBoundingClientRect().height >= 170`)));
  await goTo('Tasks');
  win.hide();
  ctx.showMainWindow();
  check('reopening the window lands on Home', await until(`document.querySelector('.home')`));

  // --- routines: two panes, shared with Tasks
  rt.db.exec('DELETE FROM routines');
  const mkR = (name: string, steps: string[]): string => { const r = rt.routines.save({ name, items: steps.map((title) => ({ title })), schedule: { type: 'daily', days: [], every: 1 } }); if (!r.ok) throw new Error('routine'); return r.value; };
  mkR('Morning Routine', ['Wake up', 'Exercise', 'Read']);
  mkR('Evening Routine', ['Review', 'Plan']);
  await sleep(500);
  await goTo('Routines');
  const left = await rect(`document.querySelector('.todaypane')`), right = await rect(`document.querySelector('.allpane')`);
  const share = left.width / (left.width + right.width);
  check("today's checklist is on the left and takes about two thirds", left.left < right.left && share > 0.63 && share < 0.71, String(share));
  check('both routines are grouped on the left without opening anything', await js(`document.querySelectorAll('.todaypane [data-routine]').length === 2`));
  await click(find('.allpane .rc-select', 'Evening Routine'), 'select routine');
  check('selecting on the right highlights it on the left', await js(`document.querySelector('.todaypane .todaygroup.is-selected').textContent.includes('Evening')`));
  await click(`document.querySelector('.todaypane [data-routine] input')`, 'tick on Routines page');
  check('a tick updates the right panel too', await until(find('.allpane .routinecard .badge', '1 /')));
  await snap('v6-routines');
  const tasksBefore = rt.tasks.list().length;
  await goTo('Tasks');
  check('Tasks shows the same routine items, separately labelled', await js(`document.querySelectorAll('.taskroutines input:checked').length === 1 && document.querySelector('.taskroutines summary').textContent.includes('not counted')`));
  await click(`document.querySelectorAll('.taskroutines input')[1]`, 'tick on Tasks page');
  const ticked = rt.routines.list().reduce((n, r) => n + r.today!.items.filter((i) => i.done).length, 0);
  check('ticking on Tasks updates the routine record, creating no task and no duplicate', ticked === 2 && rt.tasks.list().length === tasksBefore && (rt.db.prepare('SELECT COUNT(*) n FROM routine_runs').get() as { n: number }).n === 2);

  // --- journey
  rt.db.exec('DELETE FROM tasks');
  await js(`localStorage.removeItem('tb.journeySeen')`);
  const big = rt.tasks.create({ title: 'Big step', effortWeight: 4 });
  if (!big.ok) throw new Error('task');
  await goTo('Journey');
  const pos = (): Promise<number> => js(`parseFloat(document.querySelector('.walker').style.left)`);
  const pose = (): Promise<string> => js(`document.querySelector('.walker .fig').dataset.pose`);
  const x0 = await pos();
  check('the road has six regions, encounters and a throne', await js(`document.querySelectorAll('.region').length === 6 && document.querySelectorAll('.encounter').length === 10 && !!document.querySelector('.thronespot svg')`));
  rt.tasks.complete(big.value.id);
  check('completing a task makes the character walk forward', (await until(`document.querySelector('.walker .fig').dataset.pose === 'walk'`, 3000)) && (await pos()) > x0, `${x0} -> ${await pos()}`);
  check('a checkpoint flag is planted and passed encounters clear', await until(`document.querySelectorAll('.flag').length === 1 && document.querySelectorAll('.encounter').length === 8`));
  await sleep(900);
  check('the camera keeps the walking character on screen', await js(`(() => { const w = document.querySelector('.walker').getBoundingClientRect(), v = document.querySelector('.worldframe .edge-scroll').getBoundingClientRect(); return w.left >= v.left - 4 && w.right <= v.right + 4; })()`));
  await snap('v6-journey-walk');
  await sleep(4500);
  check('then settles to idle', (await pose()) === 'idle');
  const x1 = await pos();
  for (let i = 0; i < 5; i++) rt.tasks.create({ title: `later ${i}` });
  await sleep(500);
  check('adding new tasks does not move the character back', (await pos()) === x1);
  const doomed = rt.tasks.create({ title: 'Doomed', dueDate: '2030-01-01', dueTime: '10:00', consequenceMode: 'normal' });
  if (!doomed.ok) throw new Error('doomed');
  rt.db.prepare('UPDATE tasks SET due_ts = ? WHERE id = ?').run(Date.now() + 1200, doomed.value.id);
  rt.clock.poke();
  if (await until(`document.querySelector('.death button:not([disabled])')`, 8000)) await click(`document.querySelector('.death button')`, 'continue after fall');
  check('after the fall dialog, the walker plays the death pose', await until(`document.querySelector('.walker .fig').dataset.pose === 'death'`, 3000));
  check('then respawns at the same place', (await until(`['respawn','idle'].includes(document.querySelector('.walker .fig').dataset.pose)`, 6000)) && (await pos()) === x1);
  for (const p of ['idle', 'walk', 'cheer', 'death', 'respawn']) {
    const running = await js<number>(`(() => { const f = document.querySelector('.walker .fig'); f.setAttribute('class', 'fig fig-${p}'); return f.getAnimations({ subtree: true }).length; })()`);
    check(`the ${p} animation is defined`, running > 0, String(running));
  }
  {
    rt.settings.update({ app: { reducedMotion: 'on' } });
    await sleep(400);
    check('reduced motion stops the character animating', (await js<number>(`document.querySelector('.walker .fig').getAnimations({ subtree: true }).length`)) === 0);
  }

  // --- Game Mode off: companion, no journey, plain routines
  await goTo('Home');
  await click(find('.gamemode'), 'Game Mode off');
  check('off: companion profile under the character, no journey tab', (await js(`!!document.querySelector('.companion') && !document.querySelector('.charpanel .journey')`)) && !(await nav5()).includes('Journey'));
  await snap('v6-home-off');
  await goTo('Routines');
  check('off: no portal buttons, checklist still works', await js(`!document.querySelector('.allpane').textContent.includes('Enter portal') && document.querySelectorAll('.todaypane input:checked').length === 2`));
  await goTo('Home');
  await click(find('.gamemode'), 'Game Mode on');
  rt.settings.update({ app: { reducedMotion: 'system', journeyLength: 40 } });
  win.setContentSize(1280, 800);
}
