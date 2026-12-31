# Version 0.2.0: merge, redesign, themes and Stage 3

## What was taken from the secondary project (thronebound-stage2.zip)
Compared file by file; only things that were better and absent from the primary were ported, re-implemented inside the primary architecture:

| From the secondary | Now in the primary |
|---|---|
| "until DD/MM/YYYY HH:mm" line under the time; title and date hide automatically when the widget is short | `Overlay.tsx`, `overlay.css`, setting `showTargetDate` |
| Background-only transparency (panel fades, text stays readable) | setting `panelOpacity` (default 1 = original look). The primary's whole-widget opacity is kept as "Overall visibility" |
| Tracked, uppercase title typography | `.title` in `overlay.css` (Cinzel, bundled offline) |
| "Start hidden" | setting `startHidden` |
| Export / import of all data to a file | Backups page, `exportDatabase` + staged restore (SQLite file, not JSON) |
| "Reset to top-right corner" | Desktop widget page |
| Test that core logic is independent of UI/Electron | `tests/geometry-settings.test.ts` (architecture block) |

Not taken (already present, or worse): its glow and urgency algorithm, JSON storage, its time-zone handling, its dragging model, its notification settings (the primary has per-countdown reminder times), its overlay window code.

## What was preserved from the primary
SQLite storage and migrations (now version 2), preload and IPC security model, the deadline engine, the deadline clock, all countdown behaviour, tray, startup, backups, settings, project layout. Settings saved by 0.1.0 load unchanged (the old light/dark choice maps onto a theme).

## Files
Added: `src/core/{themes,task-types,task-rules,task-validation,task-repository,task-service,overlay-geometry}.ts`, `src/main/{sqlite-task-repository,glow-fingerprint}.ts`, `src/renderer/ui/*`, `src/renderer/shared/fonts.css`, `src/renderer/app/{TasksPage,TaskForm,DeathSequence}.tsx`, tests `{glow-protection,themes,tasks,geometry-settings}.test.ts`, `tests/helpers.ts`, `tests/fixtures/*`.
Changed: `database.ts` (migration 2, export), `settings.ts`, `clock.ts` (re-entrancy guard), `runtime.ts`, `index.ts`, `ipc.ts`, `api.ts`, `preload/index.ts`, `selftest.ts`, `overlay-manager.ts` (geometry moved to core), all main-window pages and styles, `overlay.css`/`Overlay.tsx` (non-glow parts only).

## Next: Stage 4
Hierarchical task manager and deadline dashboard: child tasks and drag-and-drop ordering (the model already has `parentId` and `sortOrder`), no double counting of parents in progress (uses `effortWeight`), views (list, compact, cards, kanban, calendar, deadline view), filters, search, bulk actions, undo/redo, the dashboard (upcoming, overdue, today's priorities, active task).
