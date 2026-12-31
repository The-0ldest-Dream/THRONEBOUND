# Version 0.5.0 (Stage 6)

- **Game Mode** (switch on Home, remembered). Off hides the Workshop, journey statistics, pose previews, backdrops, portals and consequence controls, and suspends character consequences. A deadline that passes while it is off is simply overdue and never causes a fall later. The character stays. Nothing is deleted or reset.
- **Routines:** daily, chosen weekdays, weekly or every N days; optional time and reminder; pause, resume, edit, delete. One record per routine per day (database primary key). Past days are never rewritten; paused days are not "missed". After a long absence at most 400 days are filled in. If the computer's time zone moves the date backwards, nothing new is created.
- **Portals:** in Game Mode a routine opens through a gate into one of four environments (or your own environment art), with an optional foe that fades as steps are ticked.
- **Custom themes:** 12 colours, live preview, save, rename, duplicate, delete, reset, JSON import/export. Imports accept plain colours only. Up to 30.
- **Built-in art:** six characters (including Ember Knight), two enemies, one boss, two obstacles, four environments, one portal. All original vector drawings in `src/renderer/app/art.tsx` and `CharacterFigure.tsx`. Enemies, the boss and obstacles appear only as routine foes; there is no journey map or combat yet.
- **Home:** three charts in a row and a compact card grid.
- **Data:** migration 5 adds `routines` and `routine_runs`. Backups and exports include them and custom themes. 0.4.0 cannot open data once 0.5.0 has upgraded it.
- **Self-test** now runs in two parts (`core`, `ui`).
