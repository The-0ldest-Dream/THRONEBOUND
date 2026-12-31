import { useMemo, useState } from 'react';
import type { AppState } from '../../core/api';
import { evaluateCountdown } from '../../core/deadline-engine';
import { formatInline, formatOverdue } from '../../core/format';
import { completionSplit, todayProgress, todaysPriorities, upcomingDeadlines, weekSummary, weeklyTrend } from '../../core/stats';
import type { Task } from '../../core/task-types';
import { useNow } from '../shared/hooks';
import { Badge, Banner, Button, Card, Icon, PageHeader, SectionTitle } from '../ui';
import { EdgeScroller } from '../ui/EdgeScroller';
import { CharacterPanel } from './CharacterPanel';
import { DayBars, SplitRing, WeekTrend } from './charts';
import type { Go } from './nav';
import { progressOf } from './RoutinesPage';
import { fmtDateTime } from './taskLabels';
import { formatCompact } from '../../core/format';
import { taskTiming } from '../../core/task-rules';

const greeting = (d: Date): string => (d.getHours() < 5 ? 'Still up' : d.getHours() < 12 ? 'Good morning' : d.getHours() < 18 ? 'Good afternoon' : 'Good evening');

export function HomePage({ state, go, openRoutine }: { state: AppState; go: Go; openRoutine: (id: string) => void }): React.ReactElement {
  const now = useNow();
  const api = window.thronebound;
  const [quick, setQuick] = useState('');
  const [msg, setMsg] = useState<string | null>(null);

  const tasks = state.tasks;
  const today = useMemo(() => todayProgress(tasks, now), [tasks, Math.floor(now / 60000)]); // eslint-disable-line react-hooks/exhaustive-deps
  const split = useMemo(() => completionSplit(tasks, now), [tasks, Math.floor(now / 60000)]); // eslint-disable-line react-hooks/exhaustive-deps
  const week = useMemo(() => weekSummary(tasks, now), [tasks, Math.floor(now / 60000)]); // eslint-disable-line react-hooks/exhaustive-deps
  const trend = useMemo(() => weeklyTrend(tasks, now, 6), [tasks, Math.floor(now / 60000)]); // eslint-disable-line react-hooks/exhaustive-deps
  const priorities = todaysPriorities(tasks, now, 5);
  const upcoming = upcomingDeadlines(tasks, now, 5);
  const primary = state.countdowns.find((c) => c.isPrimary && c.archivedAt === null);
  const view = primary ? evaluateCountdown(primary, now) : null;
  const next7 = upcomingDeadlines(tasks, now, 1000).filter((t) => t.dueTimestamp! - now < 7 * 86_400_000).length;

  const addQuick = async (): Promise<void> => {
    const title = quick.trim();
    if (!title) return;
    const r = await api.tasks.create({ title });
    if (r.ok) {
      setQuick('');
      setMsg(`Added “${r.value.title}”.`);
    } else setMsg(Object.values(r.errors)[0] ?? 'Could not add the task.');
  };
  const complete = async (t: Task): Promise<void> => {
    const r = await api.tasks.complete(t.id);
    setMsg(r.ok ? `Completed “${t.title}”.` : Object.values(r.errors)[0] ?? 'Could not complete the task.');
  };

  const weekLine =
    week.total === 0
      ? 'Nothing completed in the last 7 days yet.'
      : `${week.total} completed in the last 7 days across ${week.activeDays} of 7 days${week.previousTotal > 0 || week.total > 0 ? `, ${week.total >= week.previousTotal ? `${week.total - week.previousTotal} more` : `${week.previousTotal - week.total} fewer`} than the 7 days before.` : '.'}`;

  return (
    <div className="home">
      <div className="home-main">
        <PageHeader
          title={`${greeting(new Date(now))}`}
          subtitle={new Date(now).toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' })}
          actions={
            <>
              <button type="button" role="switch" aria-checked={state.settings.app.gameMode} className="gamemode" onClick={() => void api.settings.update({ app: { gameMode: !state.settings.app.gameMode } })}>
                <Icon name="sword" size={15} />
                Game Mode
                <span className={`switch${state.settings.app.gameMode ? ' is-on' : ''}`} aria-hidden="true"><span className="switch-thumb" /></span>
              </button>

            </>
          }
        />

        <Card className="quickadd">
          <Icon name="plus" size={18} />
          <input value={quick} onChange={(e) => setQuick(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void addQuick()} placeholder="Quick add: type a task and press Enter" aria-label="Quick add a task" maxLength={200} />
          <Button size="sm" variant="primary" disabled={!quick.trim()} onClick={() => void addQuick()}>Add</Button>
        </Card>
        {msg && <Banner tone="success" onDismiss={() => setMsg(null)}>{msg}</Banner>}

        <EdgeScroller label="the dashboard" className="home-pager">
          <section className="home-panel" aria-label="Overview">
        <div className="statgrid">
          <Stat label="Today" value={today.fraction === null ? '–' : `${Math.round(today.fraction * 100)}%`} caption={today.fraction === null ? 'Nothing due or done today' : `${today.completedToday} done · ${today.stillDue} still due`} bar={today.fraction} />
          <Stat label="Completed" value={String(split.completed)} caption={`of ${split.total} tasks in total`} />
          <Stat label="Remaining" value={String(split.remaining + split.overdue)} caption={split.overdue ? `${split.overdue} of them overdue` : 'none overdue'} />
          <Stat label="Overdue" value={String(split.overdue)} tone={split.overdue ? 'danger' : undefined} caption={split.overdue ? 'still open, review them' : 'all on track'} onClick={split.overdue ? () => go('tasks', { kind: 'filter', filter: 'overdue' }) : undefined} />
        </div>

            <div className="chartgrid">
          <Card>
            <SectionTitle>Last 7 days</SectionTitle>
            <DayBars days={week.days} />
            <p className="muted chartnote" title={weekLine}>{weekLine}</p>
          </Card>
          <Card>
            <SectionTitle>Completed vs remaining</SectionTitle>
            <SplitRing split={split} />
          </Card>
            </div>
            <div className="chartgrid even">
          <Card>
            <SectionTitle>Today&apos;s priorities</SectionTitle>
            {priorities.length === 0 ? <p className="muted">Nothing pressing. Pick something from your list, or enjoy the quiet.</p> : (
              <ul className="mini">{priorities.map((t) => <MiniRow key={t.id} task={t} now={now} onComplete={() => void complete(t)} onOpen={() => go('tasks', { kind: 'focus', taskId: t.id })} />)}</ul>
            )}
          </Card>
          <Card>
            <SectionTitle>Upcoming ({next7} in 7 days)</SectionTitle>
            {upcoming.length === 0 ? <p className="muted">No upcoming deadlines.</p> : (
              <ul className="mini">{upcoming.map((t) => <MiniRow key={t.id} task={t} now={now} onComplete={() => void complete(t)} onOpen={() => go('tasks', { kind: 'focus', taskId: t.id })} />)}</ul>
            )}
            <Button size="sm" variant="ghost" onClick={() => go('tasks', { kind: 'filter', filter: 'due-soon' })}>View due soon</Button>
          </Card>
            </div>
          </section>
          <section className="home-panel" aria-label="Trends, routines and countdown">
          <Card className="trendcard">
            <SectionTitle>Weekly trend</SectionTitle>
            <WeekTrend points={trend} />
          </Card>
            <div className="chartgrid even">
          <Card>
            <SectionTitle>Today&apos;s routines</SectionTitle>
            {state.routines.filter((r) => r.today).length === 0 ? <p className="muted">None scheduled today.</p> : (
              <ul className="mini">
                {state.routines.filter((r) => r.today).slice(0, 4).map((r) => {
                  const p = progressOf(r);
                  return (
                    <li key={r.id} className="minirow">
                      <button type="button" className="minibody" onClick={() => openRoutine(r.id)}>
                        <span className="ttitle">{r.name}</span>
                        <Badge tone={p.done === p.total ? 'success' : 'accent'}>{p.done} / {p.total}</Badge>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            <Button size="sm" variant="ghost" onClick={() => go('routines')}>All routines</Button>
          </Card>
          <Card className="countdown-card">
            <SectionTitle>Global countdown</SectionTitle>
            {view && primary ? (
              <>
                <strong>{primary.title}</strong>
                <div className="digits cdtime" aria-label={formatInline(view.remaining)}>{view.status === 'reached' ? "TIME'S UP" : formatCompact(view.remaining)}</div>
                {view.status === 'reached' && <p className="muted small">Reached {formatOverdue(view.remaining.overdueMs)} ago.</p>}
              </>
            ) : <p className="muted">No countdown yet.</p>}
            <Button size="sm" icon="hourglass" onClick={() => go('countdowns')}>Open countdowns</Button>
          </Card>
            </div>
          </section>
        </EdgeScroller>
      </div>

      <aside className="home-side">
        <CharacterPanel state={state} />
      </aside>
    </div>
  );
}

function Stat({ label, value, caption, tone, bar, onClick }: { label: string; value: string; caption: string; tone?: 'danger'; bar?: number | null; onClick?: () => void }): React.ReactElement {
  const body = (
    <>
      <span className="stat-label">{label}</span>
      <strong className={`stat-value digits${tone ? ` tone-${tone}` : ''}`}>{value}</strong>
      <span className="stat-caption">{caption}</span>
      {bar != null && <span className="stat-bar"><span style={{ width: `${Math.round(bar * 100)}%` }} /></span>}
    </>
  );
  return onClick ? <button type="button" className="stat card is-link" onClick={onClick}>{body}</button> : <div className="stat card">{body}</div>;
}

function MiniRow({ task: t, now, onComplete, onOpen }: { task: Task; now: number; onComplete: () => void; onOpen: () => void }): React.ReactElement {
  const timing = taskTiming(t, now);
  const late = timing.remaining?.reached;
  return (
    <li className="minirow">
      <button type="button" role="checkbox" aria-checked="false" aria-label={`Complete ${t.title}`} className={`cbx${late ? ' is-overdue' : ''}`} onClick={onComplete} title="Mark as completed" />
      <button type="button" className="minibody" onClick={onOpen}>
        <span className="ttitle">{t.title}</span>
        {t.dueTimestamp !== null && (
          <Badge tone={late ? 'danger' : timing.remaining!.totalMs < 86_400_000 ? 'warning' : 'accent'} icon={late ? 'alert' : 'clock'}>
            {late ? `Overdue by ${formatOverdue(timing.remaining!.overdueMs)}` : `in ${formatCompact(timing.remaining!, true)}`}
          </Badge>
        )}
        {t.dueTimestamp === null && t.priority !== 'normal' && <Badge tone={t.priority === 'urgent' ? 'danger' : 'warning'}>{t.priority}</Badge>}
      </button>
    </li>
  );
}

