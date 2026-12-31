# Version 0.6.0 (Stage 7)

- **Home:** 0.3.0 proportions restored; "Add task" and "All tasks" removed from the header; two side-by-side panels with edge handles (hover, keyboard focus, tap), trackpad, touch and Shift+wheel. The window returns to Home when reopened from the tray or minimised.
- **Routines:** today's checklists on the left (two thirds), all routines on the right. The portal is an optional button; ticking never requires it. Today's routines also appear on Tasks, outside task counts and statistics.
- **Journey (Game Mode):** six regions, throne, checkpoint flags, ten fixed encounters. Position = completed effort on a road of fixed length (20/40/80/160, default 40), so adding tasks never moves you back. **This replaces the old percentage**, which was completed ÷ all active effort. Reaching the throne starts a new road. Encounters have no combat and no penalty.
- **Character:** redrawn jointed figure used by all six skins; idle, walk, run, cheer, victory, fall, respawn, arrival. Ember Knight is the default on new installs. With Game Mode off the panel shows a companion profile.
- **Art:** wooden barrier, treasure chest and Iron Brute added.
- **Data:** no migration; one new setting (`journeyLength`).

## Limitations
- Imported enemy, obstacle and environment art is used by routines only, not on the journey road. Imported character art walks the road as a picture or sprite sheet and has no separate poses.
- The "depart" pose is defined but not used by any screen yet.
- Only the built-in chest has an opened state.
