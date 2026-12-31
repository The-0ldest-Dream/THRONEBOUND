import { useEffect, useState } from 'react';
import type { AppState, DisplayInfo } from '../../core/api';
import { DEFAULT_SETTINGS, OVERLAY_LIMITS, type Anchor } from '../../core/settings';
import { Button, Card, Checkbox, Field, PageHeader, SectionTitle, Slider, Switch } from '../ui';

export function WidgetPage({ state }: { state: AppState }): React.ReactElement {
  const o = state.settings.overlay;
  const [displays, setDisplays] = useState<DisplayInfo[]>([]);
  useEffect(() => void window.thronebound.app.displays().then(setDisplays), []);
  const set = (overlay: object): void => void window.thronebound.settings.update({ overlay });

  const num = (k: 'width' | 'height' | 'marginX' | 'marginY', label: string, min: number, max: number): React.ReactElement => (
    <Field label={label}>
      <input type="number" value={o[k]} min={min} max={max} onChange={(e) => e.target.value !== '' && set({ [k]: Number(e.target.value) })} />
    </Field>
  );

  return (
    <div className="stack">
      <PageHeader title="Desktop widget" subtitle="The countdown lives in its own window. It keeps running when this window is closed. Right-click it for quick options." />

      <Card>
        <SectionTitle>Behaviour</SectionTitle>
        <Switch checked={o.visible} onChange={(visible) => set({ visible })} label="Show the countdown on my desktop" />
        <Switch checked={o.alwaysOnTop} onChange={(alwaysOnTop) => set({ alwaysOnTop })} label="Keep it above other windows" />
        <Switch checked={o.pinned} onChange={(pinned) => set({ pinned })} label="Pin it" hint="Locks its position and size." />
        <Switch checked={o.clickThrough} onChange={(clickThrough) => set({ clickThrough })} label="Let clicks pass through it" hint="Turn this off to move or resize it. You can still reach settings from the tray icon." />
      </Card>

      <Card>
        <SectionTitle>Look</SectionTitle>
        <div className="grid2">
          <Field label="Format" hint="If the widget is too small for a format, a smaller one is used automatically.">
            <select value={o.layout} onChange={(e) => set({ layout: e.target.value })}>
              <option value="blocks">Blocks: 379 : 14 : 31 : 08</option>
              <option value="inline">One line: 379 DAYS : 14 HOURS …</option>
              <option value="compact">Compact: 379d 14h 31m 08s</option>
            </select>
          </Field>
          <div className="stack tight">
            <Checkbox checked={o.showTitle} onChange={(showTitle) => set({ showTitle })} label="Show the countdown title" />
            <Checkbox checked={o.showTargetDate} onChange={(showTargetDate) => set({ showTargetDate })} label="Show the target date under the time" hint="Needs a taller widget." />
            <Checkbox checked={o.trimZeroUnits} onChange={(trimZeroUnits) => set({ trimZeroUnits })} label="Hide units that are zero" />
          </div>
          <Slider label="Background transparency" value={Math.round(o.panelOpacity * 100)} min={10} max={100} onChange={(v) => set({ panelOpacity: v / 100 })} format={(v) => `${v}% solid`} hint="Fades only the dark panel. The text and glow stay fully visible." />
          <Slider label="Overall visibility" value={Math.round(o.opacity * 100)} min={20} max={100} onChange={(v) => set({ opacity: v / 100 })} format={(v) => `${v}%`} hint="Fades the whole widget, glow included." />
        </div>
      </Card>

      <Card>
        <SectionTitle hint="The urgency glow gets stronger as the deadline approaches. These settings are independent of the app theme.">Urgency glow</SectionTitle>
        <div className="grid2">
          <Slider label="Glow strength" value={o.glow.intensity} min={0} max={100} onChange={(v) => set({ glow: { intensity: v } })} format={(v) => (v === 0 ? 'Off' : `${v}%`)} />
          <Field label="Glow colour"><input type="color" value={o.glow.color} onChange={(e) => set({ glow: { color: e.target.value } })} /></Field>
          <Checkbox checked={o.glow.animate} onChange={(animate) => set({ glow: { animate } })} label="Gentle pulse in the last hour" hint="Never flashes. Off when reduced motion is on." />
        </div>
      </Card>

      <Card>
        <SectionTitle>Position and size</SectionTitle>
        <div className="grid2">
          <Field label="Anchor corner">
            <select value={o.anchor} onChange={(e) => set({ anchor: e.target.value as Anchor })}>
              <option value="top-right">Top right</option>
              <option value="top-left">Top left</option>
              <option value="bottom-right">Bottom right</option>
              <option value="bottom-left">Bottom left</option>
            </select>
          </Field>
          <Field label="Monitor">
            <select value={o.allMonitors ? 'all' : String(o.monitor)} onChange={(e) => (e.target.value === 'all' ? set({ allMonitors: true }) : set({ allMonitors: false, monitor: e.target.value === 'primary' ? 'primary' : Number(e.target.value) }))}>
              <option value="primary">Primary display</option>
              {displays.map((d) => <option key={d.id} value={d.id}>{d.label} · {d.width}×{d.height}</option>)}
              <option value="all">All displays</option>
            </select>
          </Field>
          {num('marginX', 'Distance from side (px)', 0, 2000)}
          {num('marginY', 'Distance from edge (px)', 0, 2000)}
          {num('width', 'Width (px)', OVERLAY_LIMITS.minWidth, OVERLAY_LIMITS.maxWidth)}
          {num('height', 'Height (px)', OVERLAY_LIMITS.minHeight, OVERLAY_LIMITS.maxHeight)}
        </div>
        <div className="actions between">
          <p className="muted">Drag the widget to move it, or drag its bottom-right corner to resize it (unless pinned).</p>
          <Button icon="refresh" onClick={() => set({ anchor: 'top-right', marginX: DEFAULT_SETTINGS.overlay.marginX, marginY: DEFAULT_SETTINGS.overlay.marginY, width: DEFAULT_SETTINGS.overlay.width, height: DEFAULT_SETTINGS.overlay.height, monitor: 'primary', allMonitors: false })}>
            Reset to top-right corner
          </Button>
        </div>
      </Card>
    </div>
  );
}
