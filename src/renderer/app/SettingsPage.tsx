import { useEffect, useState } from 'react';
import type { AppInfo, AppState } from '../../core/api';
import { THEMES, type ThemeDefinition, themeCssVars } from '../../core/themes';
import { DAY, HOUR, MINUTE } from '../../core/types';
import { Button, Card, Field, Icon, PageHeader, SectionTitle, Switch } from '../ui';
import { ThemeStudio } from './ThemeStudio';
import { DataAndBackups } from './DataAndBackups';

export function SettingsPage({ state }: { state: AppState }): React.ReactElement {
  const a = state.settings.app;
  const [info, setInfo] = useState<AppInfo | null>(null);
  useEffect(() => void window.thronebound.app.info().then(setInfo), []);
  const set = (app: object): void => void window.thronebound.settings.update({ app });

  return (
    <div className="stack">
      <PageHeader title="Settings" />
      <nav className="settings-nav" aria-label="Settings sections">
        {[['appearance', 'Appearance'], ...(a.gameMode ? [['consequences', 'Character consequences']] : []), ['behaviour', 'Behaviour'], ['data-backups', 'Data & backups'], ['about', 'About']].map(([id, label]) => (
          <Button key={id} size="sm" variant="ghost" onClick={() => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>{label}</Button>
        ))}
      </nav>

      <Card id="appearance" className="settings-section">
        <SectionTitle hint="Changes the whole application. The desktop countdown keeps its own look and glow.">Appearance</SectionTitle>
        <div className="themegrid" role="radiogroup" aria-label="Theme">
          {THEMES.map((t) => <ThemeCard key={t.id} theme={t} selected={a.themeId === t.id} onSelect={() => set({ themeId: t.id })} />)}
        </div>
        <ThemeStudio state={state} />
        <div className="grid2">
          <Field label="Date format">
            <select value={a.dateFormat} onChange={(e) => set({ dateFormat: e.target.value })}>
              <option value="system">Follow this computer</option>
              <option value="dmy">DD/MM/YYYY</option>
              <option value="mdy">MM/DD/YYYY</option>
              <option value="ymd">YYYY-MM-DD</option>
            </select>
          </Field>
          <Field label="Time format">
            <select value={a.timeFormat} onChange={(e) => set({ timeFormat: e.target.value })}>
              <option value="system">Follow this computer</option>
              <option value="12">12-hour (AM/PM)</option>
              <option value="24">24-hour</option>
            </select>
          </Field>
        </div>
        <Field label="Motion">
          <select value={a.reducedMotion} onChange={(e) => set({ reducedMotion: e.target.value })}>
            <option value="system">Follow Windows</option>
            <option value="on">Reduce motion</option>
            <option value="off">Allow motion</option>
          </select>
        </Field>
      </Card>

      {a.gameMode && <Card id="consequences" className="settings-section">
        <SectionTitle hint="What happens to your character when a task deadline passes. Your tasks, history and checkpoints are never deleted.">Character consequences</SectionTitle>
        <Switch checked={a.consequences.enabled} onChange={(enabled) => set({ consequences: { enabled } })} label="Enable character consequences" hint="When off, missed deadlines are only marked overdue. Each task also chooses for itself." />
        <div className="grid2">
          <Field label="Default mode for new tasks">
            <select value={a.consequences.defaultMode} onChange={(e) => set({ consequences: { defaultMode: e.target.value } })}>
              <option value="visual">Visual only</option>
              <option value="normal">Normal</option>
              <option value="strict">Strict</option>
            </select>
          </Field>
          <Field label="Default grace period">
            <select value={a.consequences.defaultGraceMs} onChange={(e) => set({ consequences: { defaultGraceMs: Number(e.target.value) } })}>
              {[[0, 'None'], [5 * MINUTE, '5 minutes'], [15 * MINUTE, '15 minutes'], [30 * MINUTE, '30 minutes'], [HOUR, '1 hour'], [DAY, '1 day']].map(([ms, label]) => <option key={ms} value={ms}>{label}</option>)}
              {![0, 5 * MINUTE, 15 * MINUTE, 30 * MINUTE, HOUR, DAY].includes(a.consequences.defaultGraceMs) && <option value={a.consequences.defaultGraceMs}>{Math.round(a.consequences.defaultGraceMs / MINUTE)} minutes</option>}
            </select>
          </Field>
        </div>
      </Card>}

      <Card id="behaviour" className="settings-section">
        <SectionTitle>Behaviour</SectionTitle>
        <Switch checked={a.minimizeToTray} onChange={(minimizeToTray) => set({ minimizeToTray })} label="Closing this window keeps Thronebound in the tray" hint="The countdown widget stays on your desktop. Quit from the tray icon." />
        <Switch
          checked={a.startWithWindows}
          disabled={info ? !info.startupSupported : true}
          onChange={(startWithWindows) => set({ startWithWindows })}
          label="Start with Windows"
          hint={info && !info.startupSupported ? (info.portable ? 'Not available in the portable version. Use the installer for this.' : 'Available in the installed Windows version.') : 'Starts quietly in the tray with the widget visible.'}
        />
        <Switch checked={a.startHidden} onChange={(startHidden) => set({ startHidden })} label="Open in the tray, without this window" hint="The widget still appears. Open this window from the tray icon or by double-clicking the widget." />
        <Switch checked={a.notifications.enabled} onChange={(enabled) => set({ notifications: { enabled } })} label="Show desktop notifications" hint="Each countdown chooses its own reminder times." />
      </Card>

      <DataAndBackups />

      {info && (
        <Card id="about" className="aboutcard settings-section">
          <p className="muted">Thronebound {info.version}{info.isDev ? ' (development build)' : ''} · time zone of this computer: {info.systemZone}</p>
          <p className="muted">Your data is stored in: {info.userDataDir}</p>
        </Card>
      )}
    </div>
  );
}

function ThemeCard({ theme, selected, onSelect }: { theme: ThemeDefinition; selected: boolean; onSelect: () => void }): React.ReactElement {
  return (
    <button type="button" role="radio" aria-checked={selected} className={`themecard${selected ? ' is-selected' : ''}`} onClick={onSelect}>
      <ThemePreview theme={theme} />
      <span className="themename">
        {selected && <Icon name="check" size={14} />}
        {theme.name}
      </span>
      <small>{theme.description}</small>
    </button>
  );
}

/** A miniature of the real interface painted with the theme's own tokens. */
export function ThemePreview({ theme }: { theme: ThemeDefinition }): React.ReactElement {
  return (
    <div className="themepreview" data-edge={theme.style.edge} style={themeCssVars(theme) as React.CSSProperties} aria-hidden="true">
      <div className="tp-side">
        <span className="tp-dot" />
        <span className="tp-line active" />
        <span className="tp-line" />
        <span className="tp-line" />
      </div>
      <div className="tp-main">
        <span className="tp-title" style={{ textTransform: theme.style.headingCase === 'upper' ? 'uppercase' : 'none' }}>Deadline</span>
        <div className="tp-card">
          <span className="tp-digits">12 : 04 : 31</span>
          <span className="tp-text" />
        </div>
        <div className="tp-row">
          <span className="tp-btn">Create</span>
          <span className="tp-chip">Overdue</span>
        </div>
      </div>
    </div>
  );
}
