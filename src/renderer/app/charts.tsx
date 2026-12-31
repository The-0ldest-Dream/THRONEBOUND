import { Fragment } from 'react';
import type { DayBucket, Split, WeekPoint } from '../../core/stats';

const weekday = (ts: number): string => new Date(ts).toLocaleDateString([], { weekday: 'short' });
const monthDay = (ts: number): string => new Date(ts).toLocaleDateString([], { month: 'short', day: 'numeric' });

/** Completed tasks for each of the last seven days. Real counts only: an empty week draws empty bars and says so. */
export function DayBars({ days }: { days: DayBucket[] }): React.ReactElement {
  const W = 460, H = 228, padL = 26, padR = 8, padT = 22, padB = 30;
  const max = Math.max(1, ...days.map((d) => d.count));
  const top = Math.max(4, Math.ceil(max / 2) * 2); // a tidy axis maximum
  const bw = (W - padL - padR) / days.length;
  const y = (v: number): number => padT + (H - padT - padB) * (1 - v / top);
  const total = days.reduce((n, d) => n + d.count, 0);
  const ticks = [0, top / 2, top];
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Tasks completed per day over the last ${days.length} days: ${days.map((d) => `${weekday(d.start)} ${d.count}`).join(', ')}`}>
      {ticks.map((t) => (
        <Fragment key={t}>
          <line x1={padL} x2={W - padR} y1={y(t)} y2={y(t)} className="chart-grid" />
          <text x={padL - 6} y={y(t) + 4} textAnchor="end" className="chart-axis">{t}</text>
        </Fragment>
      ))}
      {days.map((d, i) => {
        const x = padL + i * bw + bw * 0.2;
        const w = bw * 0.6;
        const h = Math.max(d.count > 0 ? 3 : 0, y(0) - y(d.count));
        return (
          <g key={d.key}>
            <rect x={x} y={y(0) - h} width={w} height={h} rx="4" className={d.isToday ? 'bar bar-today' : 'bar'}><title>{`${d.key}: ${d.count} completed`}</title></rect>
            {d.count > 0 && <text x={x + w / 2} y={y(0) - h - 6} textAnchor="middle" className="chart-value">{d.count}</text>}
            <text x={x + w / 2} y={H - 10} textAnchor="middle" className={d.isToday ? 'chart-axis is-today' : 'chart-axis'}>{d.isToday ? 'Today' : weekday(d.start)}</text>
          </g>
        );
      })}
      {total === 0 && <text x={W / 2} y={H / 2 - 4} textAnchor="middle" className="chart-empty">Nothing completed in this period yet</text>}
    </svg>
  );
}

/** Completed / remaining / overdue as a ring, with the completed percentage in the middle. */
export function SplitRing({ split }: { split: Split }): React.ReactElement {
  const R = 54, C = 2 * Math.PI * R;
  const segs = [
    { key: 'completed', value: split.completed, cls: 'seg-done', label: 'Completed' },
    { key: 'remaining', value: split.remaining, cls: 'seg-open', label: 'Remaining' },
    { key: 'overdue', value: split.overdue, cls: 'seg-late', label: 'Overdue' },
  ];
  let offset = 0;
  const pct = split.total === 0 ? 0 : Math.round((split.completed / split.total) * 100);
  return (
    <div className="ringwrap">
      <svg className="ring" viewBox="0 0 140 140" role="img" aria-label={`${split.completed} completed, ${split.remaining} remaining, ${split.overdue} overdue`}>
        <circle cx="70" cy="70" r={R} className="ring-track" />
        {split.total > 0 && segs.map((s) => {
          const len = (s.value / split.total) * C;
          const el = s.value > 0 ? <circle key={s.key} cx="70" cy="70" r={R} className={`ring-seg ${s.cls}`} strokeDasharray={`${Math.max(0, len - 1.5)} ${C - Math.max(0, len - 1.5)}`} strokeDashoffset={-offset} transform="rotate(-90 70 70)" /> : null;
          offset += len;
          return el;
        })}
        <text x="70" y="68" textAnchor="middle" className="ring-pct">{split.total === 0 ? '–' : `${pct}%`}</text>
        <text x="70" y="86" textAnchor="middle" className="ring-sub">completed</text>
      </svg>
      <ul className="legend">
        {segs.map((s) => (
          <li key={s.key}><span className={`swatch ${s.cls}`} />{s.label}<strong>{s.value}</strong></li>
        ))}
      </ul>
    </div>
  );
}

/** Completions in each of the last weeks (rolling seven-day windows). */
export function WeekTrend({ points }: { points: WeekPoint[] }): React.ReactElement {
  const W = 460, H = 150, padL = 26, padR = 14, padT = 18, padB = 28;
  const max = Math.max(1, ...points.map((p) => p.count));
  const top = Math.max(4, Math.ceil(max / 2) * 2);
  const x = (i: number): number => padL + (i * (W - padL - padR)) / Math.max(1, points.length - 1);
  const y = (v: number): number => padT + (H - padT - padB) * (1 - v / top);
  const path = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)} ${y(p.count).toFixed(1)}`).join(' ');
  const area = `${path} L${x(points.length - 1)} ${y(0)} L${x(0)} ${y(0)} Z`;
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Tasks completed in each of the last ${points.length} weeks: ${points.map((p) => p.count).join(', ')}`}>
      {[0, top / 2, top].map((t) => (
        <Fragment key={t}>
          <line x1={padL} x2={W - padR} y1={y(t)} y2={y(t)} className="chart-grid" />
          <text x={padL - 6} y={y(t) + 4} textAnchor="end" className="chart-axis">{t}</text>
        </Fragment>
      ))}
      <path d={area} className="trend-area" />
      <path d={path} className="trend-line" />
      {points.map((p, i) => (
        <g key={p.start}>
          <circle cx={x(i)} cy={y(p.count)} r={i === points.length - 1 ? 4.5 : 3.2} className={i === points.length - 1 ? 'dot dot-now' : 'dot'}><title>{`Week of ${monthDay(p.start)}: ${p.count} completed`}</title></circle>
          <text x={x(i)} y={H - 8} textAnchor="middle" className="chart-axis">{monthDay(p.start)}</text>
        </g>
      ))}
    </svg>
  );
}
