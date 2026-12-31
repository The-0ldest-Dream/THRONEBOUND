# Windows manual checklist (not testable on the build machine)

Run through these on a real Windows PC after `npm run dist:win`. Tick each when verified.

- [ ] Installer runs, creates shortcuts, app starts, tray icon appears.
- [ ] Create a countdown; the widget appears top-right of the primary monitor.
- [ ] Open a browser, a text editor and a full-screen video: widget stays visible (it will not show over true exclusive-fullscreen games).
- [ ] Typing in another app is never interrupted when the widget updates (it must not take focus).
- [ ] Drag the widget; drag its bottom-right corner to resize; pin it and confirm it can no longer move.
- [ ] Right-click the widget: menu opens. Double-click: main window opens.
- [ ] Close the main window: widget keeps counting; tray menu still works; "Quit" exits everything.
- [ ] Put the PC to sleep for a few minutes, wake it: widget shows the right time within a second.
- [ ] Create a countdown for 2 minutes ahead, put the PC to sleep past it, wake: one "Time's up" notification, not several.
- [ ] Reboot with "Start with Windows" on: app starts hidden in the tray, widget visible.
- [ ] Change Windows display scaling (125%/150%): widget stays in the corner and readable.
- [ ] Two monitors: choose monitor 2; choose "All displays"; unplug monitor 2: widget moves to the primary display.
- [ ] Change Windows time zone: countdowns that follow the computer's zone move; others do not.
- [ ] Uninstall: app removed, data folder kept.

## Added in 0.3.0
- [ ] Before testing, quit any older Thronebound from the tray icon.
- [ ] `npm install`, `npm test` (all pass, no EBUSY/EPERM), `npm run dev` (no Vite warning), `npm run dist:win`.
- [ ] New icon on the installer, desktop shortcut, Start menu, taskbar, window title bar and tray (Windows may cache old icons until sign-out).
- [ ] Drag a task with the real mouse: above, below, and onto another task.
- [ ] Home at your display scaling; narrow the window and check nothing is clipped.
- [ ] Open the app twice: the second launch shows the first window and exits without GPU cache errors.
