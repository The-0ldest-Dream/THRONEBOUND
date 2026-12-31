import { useEffect, useMemo, useRef } from 'react';
import type { CSSProperties, PointerEvent as ReactPointerEvent } from 'react';
import { formatDate, formatTime } from '../../core/datetime';
import { evaluateCountdown } from '../../core/deadline-engine';
import { formatCompact, formatInline, formatOverdue, segmentsFor } from '../../core/format';
import { chooseLayout } from '../../core/layout';
import { glowFor } from '../../core/urgency';
import { useAppState, useNow, useSize } from '../shared/hooks';

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

export function Overlay(): React.ReactElement | null {
  const state = useAppState();
  const now = useNow();
  const rootRef = useRef<HTMLDivElement>(null);
  const size = useSize(rootRef);

  const o = state?.settings.overlay;
  const primary = useMemo(() => state?.countdowns.find((c) => c.isPrimary && c.archivedAt === null), [state]);

  useEffect(() => {
    const reduce = state?.settings.app.reducedMotion;
    const system = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    document.documentElement.dataset.reduceMotion = String(reduce === 'on' || (reduce === 'system' && system));
  }, [state?.settings.app.reducedMotion]);

  // Always render the measured frame so the size observer attaches on first mount.
  if (!state || !o) return <div ref={rootRef} className="frame" />;

  const view = primary ? evaluateCountdown(primary, now) : null;
  const glow = glowFor(view?.urgency ?? 'calm', o.glow);
  const innerW = Math.max(0, size.width - 16 - 20);
  const innerH = Math.max(0, size.height - 16 - 14);
  // Like the miniature countdown it was borrowed from: the title and the target date
  // quietly disappear when the widget is too short for them.
  const showTitle = o.showTitle && Boolean(view) && size.height >= 62;
  const showTarget = o.showTargetDate && view?.status === 'running' && size.height >= 100;
  const titleH = (showTitle ? 16 : 0) + (showTarget ? 14 : 0);

  const startDrag = (mode: 'move' | 'resize') => (e: ReactPointerEvent<HTMLElement>) => {
    if (e.button !== 0 || o.pinned) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    window.thronebound.overlay.beginDrag(mode);
  };
  const stopDrag = (): void => window.thronebound.overlay.endDrag();

  let body: React.ReactNode;
  let ariaLabel = 'No countdown set';

  if (!view) {
    body = (
      <div className="empty" style={{ fontSize: clamp(innerH * 0.3, 11, 16) }}>
        No countdown set
        <small>Double-click to create one</small>
      </div>
    );
  } else if (view.status === 'reached') {
    const fs = clamp(Math.min(innerW / 6.4, (innerH - titleH) * 0.62), 12, 56);
    ariaLabel = `${view.countdown.title}: time's up`;
    body = (
      <div className="timesup">
        <span className="timesup-text" style={{ fontSize: fs }}>
          TIME&apos;S UP
        </span>
        {innerH - titleH > 52 && <span className="sub">{formatOverdue(view.remaining.overdueMs)} ago</span>}
      </div>
    );
  } else {
    const r = view.remaining;
    const layout = chooseLayout(o.layout, size.width, size.height, r, showTitle);
    ariaLabel = `${view.countdown.title}: ${formatInline(r)}`;
    const avail = innerH - titleH;
    if (layout === 'inline') {
      const text = formatInline(r);
      const fs = clamp(Math.min(innerW / (text.length * 0.64), avail * 0.55), 10, 34);
      body = (
        <div className="inline digits" style={{ fontSize: fs }}>
          {text}
        </div>
      );
    } else if (layout === 'compact') {
      const text = formatCompact(r, o.trimZeroUnits);
      const fs = clamp(Math.min(innerW / (text.length * 0.6), avail * 0.7), 10, 60);
      body = (
        <div className="compact digits" style={{ fontSize: fs }}>
          {text}
        </div>
      );
    } else {
      const segs = segmentsFor(r).filter((s) => !(o.trimZeroUnits && s.key === 'days' && r.days === 0));
      const chars = segs.reduce((n, s) => n + s.value.length, 0);
      const fs = clamp(Math.min(innerW / (chars * 0.62 + (segs.length - 1) * 1.1), avail * 0.6), 12, 64);
      body = (
        <div className="blocks" style={{ fontSize: fs }}>
          {segs.map((s, i) => (
            <div className="seg" key={s.key}>
              <span className="digits">{s.value}</span>
              <span className="unit" style={{ fontSize: Math.max(8, fs * 0.26) }}>
                {s.label}
              </span>
              {i < segs.length - 1 && <span className="colon digits" aria-hidden="true">:</span>}
            </div>
          ))}
        </div>
      );
    }
  }

  const style = {
    '--rgb': glow.rgb,
    '--alpha': glow.alpha,
    '--blur': `${glow.blurPx}px`,
    '--pulse-ms': `${glow.pulsePeriodMs}ms`,
    '--pulse-low': 1 - glow.pulseDepth,
    '--opacity': o.opacity,
    '--panel': o.panelOpacity,
  } as CSSProperties;

  return (
    <div
      ref={rootRef}
      className={`frame urgency-${view?.urgency ?? 'none'}${glow.pulse ? ' pulse' : ''}${o.pinned ? ' pinned' : ''}`}
      style={style}
      onPointerDown={startDrag('move')}
      onPointerUp={stopDrag}
      onPointerCancel={stopDrag}
      onDoubleClick={() => window.thronebound.app.openMain()}
      onContextMenu={(e) => {
        e.preventDefault();
        window.thronebound.overlay.contextMenu();
      }}
    >
      <div className="widget" role="timer" aria-label={ariaLabel}>
        <div className="glow-layer" />
        {view && showTitle && (
          <div className="title" title={view.countdown.description || view.countdown.title}>
            {view.countdown.title}
          </div>
        )}
        <div className="content">{body}</div>
        {view && showTarget && <div className="target">until {formatDate(view.countdown.localDate, state.settings.app.dateFormat)} {formatTime(view.countdown.localTime, state.settings.app.timeFormat)}</div>}
        {!o.pinned && <div className="grip" onPointerDown={startDrag('resize')} onPointerUp={stopDrag} onPointerCancel={stopDrag} title="Drag to resize" />}
      </div>
    </div>
  );
}
