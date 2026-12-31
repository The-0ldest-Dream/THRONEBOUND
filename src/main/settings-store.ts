import type { DatabaseSync } from 'node:sqlite';
import { DEFAULT_SETTINGS, applySettingsPatch, sanitizeSettings, type Settings } from '../core/settings';
import { PREVIOUS_DEFAULT_THEME_ID } from '../core/themes';

/** Settings live in the database as one validated JSON blob. */
export class SettingsStore {
  private current: Settings;
  private listeners = new Set<(s: Settings) => void>();

  constructor(private readonly db: DatabaseSync) {
    const row = db.prepare("SELECT value FROM settings WHERE key = 'settings'").get() as { value: string } | undefined;
    let parsed: unknown = undefined;
    try {
      parsed = row ? JSON.parse(row.value) : undefined;
    } catch {
      parsed = undefined;
    }
    this.current = sanitizeSettings(parsed, DEFAULT_SETTINGS);
    // A new default theme must not repaint an existing installation that never picked one.
    const chosen = (parsed as { app?: { themeId?: unknown; theme?: unknown } } | undefined)?.app;
    if (chosen?.themeId === undefined && chosen?.theme === undefined && this.hasEarlierData()) {
      this.current = this.update({ app: { themeId: PREVIOUS_DEFAULT_THEME_ID } });
    }
  }

  private hasEarlierData(): boolean {
    const r = this.db.prepare('SELECT (SELECT COUNT(*) FROM countdowns) + (SELECT COUNT(*) FROM tasks) AS n').get() as { n: number };
    return Number(r.n) > 0;
  }

  get(): Settings {
    return this.current;
  }

  update(patch: unknown): Settings {
    this.current = applySettingsPatch(this.current, patch);
    this.db
      .prepare("INSERT INTO settings (key, value) VALUES ('settings', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
      .run(JSON.stringify(this.current));
    for (const fn of this.listeners) fn(this.current);
    return this.current;
  }

  onChanged(fn: (s: Settings) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
}
