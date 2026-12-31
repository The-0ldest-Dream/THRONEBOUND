# Thronebound

A deadline-driven productivity system with a living fantasy world around it.
**Version 0.6.0:** countdowns and desktop widget, tasks, routines, the journey to the throne, Game Mode, custom themes, Home dashboard, Asset Workshop. See `docs/CHANGES-0.6.0.md`.

## Commands

| Command | What it does |
|---|---|
| `npm install` | Install everything (run once). |
| `npm run dev` | Run the app with live reload for the screens. |
| `npm run build` | Compile the app into `dist/`. |
| `npm test` | Run the automated unit tests. |
| `npm run selftest` | Start the real app in a throw-away data folder and check windows, IPC and the deadline clock end to end. (On Linux use `xvfb-run -a npm run selftest`.) |
| `npm run dist:win` | Build the Windows installer and portable `.exe` into `release/`. |

Requirements: Node.js 22.12 or newer, on Windows 10/11 for `dist:win`.

## Building the Windows executable

Run these in PowerShell inside the project folder, on a Windows PC:

```
npm install
npm test
npm run dist:win
```

You get, in `release/`:
- `Thronebound-0.6.0-setup.exe`: installer (choose folder, desktop and Start-menu shortcuts, uninstall support; your data is kept on uninstall).
- `Thronebound-0.6.0-portable.exe`: single-file version, no install.

"Start with Windows" only works in the installed version (the portable file lives in a temporary folder).
Because the installer is unsigned, Windows SmartScreen may show "Windows protected your PC". Choose **More info → Run anyway**.

## How the countdown stays correct

- Each countdown stores one **absolute target instant** (UTC milliseconds). Nothing is ever "decremented".
- Every display recomputes `target − now` from the system clock, once per second and immediately after wake, focus or unlock. Sleep, restarts and clock changes therefore cannot cause drift.
- You type a wall-clock date/time. It is converted once using the deadline's time zone. By default the deadline stays at the same moment if you travel; tick *Follow this computer's time zone* to keep the same clock time instead.
- DST edge cases: a time that does not exist (spring forward) moves forward; a time that happens twice (fall back) uses the first occurrence.
- The **DeadlineClock** (main process) wakes only when something is due, and records "reached" and each notification in the database *before* announcing it. That is why a deadline can fire only once, even across restarts.
- The overlay is a separate window. It does not need the main window and does not depend on any game code.

## Protected glow

The urgency glow of the desktop countdown is a protected feature and is unchanged from Stages 1–2. Three guards keep it that way:

- `tests/glow-protection.test.ts` pins the glow algorithm's output for every level and settings combination, the default glow settings, a hash of `src/core/urgency.ts`, and a hash of the glow CSS rules.
- `npm run selftest` (development tree) compares the *computed styles of the real overlay* at every urgency level, with custom intensity/colour/animation and with reduced motion, against `tests/fixtures/glow-fingerprint.json`, which was recorded from the original build.
- App themes never touch overlay settings, and the overlay does not use theme colours.

To change the glow on purpose, update both fixtures in the same change and say why.

## Themes

Seven themes live in `src/core/themes.ts`: Obsidian & Gilded (default), Crimson Oath, Frostbound, Arcane Violet, Emerald Keep, Ivory Parchment, Midnight Azure. A theme is plain data (22 colour tokens plus radius, texture, edge style and heading case). To add one, add an object to `THEMES`; `validateTheme` and `tests/themes.test.ts` check that it is complete and meets contrast minimums (WCAG 4.5:1 for text, 7:1 for body text). `resolveTheme(id, extraThemes)` already accepts extra definitions, so user-made themes can be added later without changing anything else.

## Tasks, deadlines and consequences (Stage 3)

- A task may have a deadline (date, time, time zone, stored as an absolute instant), a priority, an effort weight, a parent task, and an optional **consequence mode** with an optional **grace period**.
- Remaining time is always `deadline − now`. Tasks without a deadline never have consequences. Consequences are **off by default** and must be switched on per task; a global switch in Settings turns them all off.
- A task is **overdue** from its deadline. The consequence fires only when **deadline + grace** has passed and the task is still open.
- **Visual only:** the fall effect plays, nothing else. **Normal:** the character falls and respawns at the latest valid checkpoint. **Strict:** the same respawn with a longer, more dramatic sequence that you must acknowledge ("Rise again"). Strict does not delete or reset anything real. Stage 6 will attach journey-progress effects to the modes; until the journey exists, the difference between Normal and Strict is the presentation.
- Completing a task creates a **checkpoint**. Reopening it makes that checkpoint stop counting (the record stays).
- Resolution is **idempotent**: a task's consequence is recorded once per deadline (`UNIQUE(task_id, deadline_ts)` plus a resolved flag, set in one transaction), so restarts, wake-ups and several tasks expiring together cannot repeat a fall.
- A consequence must be armed *before* its moment passes. Enabling it on an already-overdue task, reopening or restoring an overdue task, or switching the global switch back on does not kill retroactively; it is recorded as "suppressed".
- Editing a deadline gives the new deadline a fresh chance; the old one and any fall stay in the task's history.
- Nothing is ever deleted by a consequence. Falls you have not seen (including ones that happened while the app was closed) are shown once when you open the window.

## Project map

```
src/core/       Pure logic, no Electron: engine, time zones, formatting, urgency, clock, countdown + task services, rules, themes, settings
src/main/       Electron main process: database, backups, overlay window, tray, IPC, startup
src/preload/    The only bridge between pages and the main process
src/renderer/   countdown/ (overlay page)   app/ (main window pages)   ui/ (design system: components, icons, theme applier)
tests/          Automated tests
```

Later stages plug in without rewriting this: task deadlines implement the same `DeadlineSource` interface that countdowns use, new tables are added as new numbered migrations in `src/main/database.ts`, and new windows (journey companion) are added next to the overlay manager.

## Data location

`%APPDATA%\Thronebound\` holds `thronebound.sqlite`, `backups\` (daily automatic, last 14 kept) and `logs\`.
