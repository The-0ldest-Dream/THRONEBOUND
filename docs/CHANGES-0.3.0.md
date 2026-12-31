# Version 0.3.0: Stage 4 (checklist, Home dashboard) and reliability fixes

## Diagnosis of the reported problems
- **Overdue tasks "disappearing"**: confirmed in the 0.2.0 code. The default Tasks view showed only tasks that were not yet due, so a task left it the moment its deadline passed (it moved to a separate Overdue tab). The default view now holds all unfinished work.
- **Completion and creation hard to find**: the app opened on Countdowns, there was no quick add, no subtasks and no checklist. A second fragility: the "New task" and "New countdown" buttons did nothing until a background call had returned; that dependency is removed.
- **Running an old copy (likely, not proven)**: closing the window kept the app in the tray, so a later `npm run dev` could only hand over to that older copy. A second launch now says so and exits; in development, closing the window quits.
- **EBUSY / EPERM test failures**: `openDatabase` left the SQLite handle open when a PRAGMA or migration threw. Both open paths now close it (`tests/database-handles.test.ts`), and one test that leaked a handle is fixed.
- **Vite `__dirname` warning**: the config now derives its folder from `import.meta.url`.
- **GPU "persistent cache" errors**: this is the message of a second Electron process finding the cache locked, most likely the tray case above. The second process now exits immediately. Not reproducible on Linux, so **unverified on Windows**. Hardware acceleration is untouched and nothing is deleted.
- **`npm run dist:win`** would have failed since 0.1.0: the artifact name used a `${target}` macro that does not exist. Fixed.

## New
- **Tasks**: nested checklist, checkboxes at every level, group progress, collapse, inline "add subtask", quick add, "create and add another", drag-and-drop (reorder and re-parent) plus Move up/down, filters (Open, Due soon = 48 h, Overdue, Completed, All, Archived), search, priority filter, four sort orders, undo, completed-late record, original deadline kept, archive/restore of subtrees, permanent delete only from Archived.
- **Home** (opens first): today, completed, remaining, overdue; 7-day bars; completed/remaining ring; 6-week trend; priorities, upcoming, overdue, current task, global countdown; character panel with six skins and three pose previews.
- **Navigation**: Home, Countdowns, Tasks, Desktop widget, Settings (bottom). Backups moved to Settings > Data & backups.
- **Icon**: crown, downward sword and broken crimson ring (`scripts/make-icons.py`).
- **Data**: migration 3 adds `original_due_ts` and `completed_due_ts`, backfilled from history. Earlier migrations are unchanged.

## Not in this version
Kanban and calendar views, bulk actions, multi-step undo/redo, tags, attachments, routines, the journey scene.
