# Version 0.4.0: refinement

- **Calendar and time picker:** custom, shared by countdown and task forms. Keyboard: arrows, PageUp/PageDown (with Shift for years), Home/End, Enter, Escape. Typing works. Date and time formats are a setting; stored values are still `YYYY-MM-DD` and `HH:mm`, and the deadline engine is unchanged. Shortcuts only fill the fields.
- **Deletion:** fixed a failure when another task's fall referenced the deleted task's checkpoint. "Delete permanently" is now in every task's details, in any state. Countdown deletion is unchanged (archive, then delete).
- **Asset Workshop:** PNG, JPG, WebP, GIF, sprite sheets (rows, columns, frame time). 5 MB per image, 60 MB in total, stored in the database so backups and exports include them. Character art can replace the Home figure; environment art can be its backdrop. Enemy and obstacle art has no place to appear yet. "Reduce motion" holds sprite sheets on the first frame but cannot pause an animated GIF.
- **Icon:** the official emblem (`assets/emblem-source.png`) on black. At 48 px and below the iron is lightened so it stays visible; the outline is unchanged.
- **Theme:** Crimson Oath for new installs. Existing data keeps its previous look.
- **Removed as repeated information:** the Home "Overdue" and "Current task" cards (both already in Today's priorities and the Overdue figure) and the Tasks overdue banner.
- **Data:** migration 4 adds the `assets` table. A database opened by 0.4.0 cannot be opened by 0.3.0.
