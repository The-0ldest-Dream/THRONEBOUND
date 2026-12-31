import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAppState, useNow } from '../shared/hooks';
import type { ReachedPayload } from '../../core/api';
import { formatCompact } from '../../core/format';
import { compareByDeadline, taskPhase, taskTiming } from '../../core/task-rules';
import { Banner, DialogProvider, Icon, type IconName } from '../ui';
import { BrandMark } from '../ui/BrandMark';
import { applyTheme } from '../ui/theme';
import { setDisplayFormats } from '../ui/formats';
import { CountdownsPage } from './CountdownsPage';
import { DeathSequence } from './DeathSequence';
import { JourneyPage } from './JourneyPage';
import { HomePage } from './HomePage';
import type { Go, PageId } from './nav';
import { RoutinesPage } from './RoutinesPage';
import { SettingsPage } from './SettingsPage';
import { TasksPage, type TasksIntent } from './TasksPage';
import { WidgetPage } from './WidgetPage';
import { WorkshopPage } from './WorkshopPage';

/** The main navigation. Settings is deliberately last and pinned to the bottom of the sidebar. */
const MAIN_PAGES: Array<{ id: PageId; label: string; icon: IconName }> = [
  { id: 'home', label: 'Home', icon: 'home' },
  { id: 'countdowns', label: 'Countdowns', icon: 'hourglass' },
  { id: 'tasks', label: 'Tasks', icon: 'tasks' },
  { id: 'routines', label: 'Routines', icon: 'refresh' },
  { id: 'journey', label: 'Journey', icon: 'flag' },
  { id: 'widget', label: 'Desktop widget', icon: 'monitor' },
  { id: 'workshop', label: 'Workshop', icon: 'palette' },
];

export function App(): React.ReactElement {
  const state = useAppState();
  const now = useNow();
  const [page, setPage] = useState<PageId>('home'); // Home is the first thing you see
  const [intent, setIntent] = useState<TasksIntent | null>(null);
  const [reached, setReached] = useState<ReachedPayload | null>(null);

  const [routineId, setRoutineId] = useState<string | null>(null);
  const openRoutine = useCallback((id: string) => { setRoutineId(id); setPage('routines'); }, []);
  const go: Go = useCallback((p, i) => {
    setIntent(i ?? null);
    setRoutineId(null);
    setPage(p);
  }, []);
  const intentDone = useCallback(() => setIntent(null), []);
  const mainRef = useRef<HTMLElement>(null);
  // Each page starts at its top instead of inheriting the previous page's scroll position.
  useEffect(() => void mainRef.current?.scrollTo(0, 0), [page]);

  useEffect(() => window.thronebound.onReached(setReached), []);
  useEffect(() => window.thronebound.onGoHome(() => go('home')), [go]);

  useEffect(() => {
    if (!state) return;
    applyTheme(state.settings.app.themeId, state.settings.app.customThemes);
    const { reducedMotion } = state.settings.app;
    const system = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    document.documentElement.dataset.reduceMotion = String(reducedMotion === 'on' || (reducedMotion === 'system' && system));
  }, [state]);

  const next = useMemo(() => {
    if (!state) return null;
    return state.tasks.filter((t) => t.dueTimestamp !== null && t.completedAt === null && t.archivedAt === null && t.dueTimestamp > now).sort(compareByDeadline)[0] ?? null;
  }, [state, now]);

  if (!state) return <div className="loading">Loading…</div>;
  setDisplayFormats(state.settings.app.dateFormat, state.settings.app.timeFormat);
  const game = state.settings.app.gameMode;
  const shown = (page === 'workshop' || page === 'journey') && !game ? 'home' : page;
  const overdue = state.tasks.filter((t) => taskPhase(t, now) === 'overdue').length;

  const navButton = (id: PageId, label: string, icon: IconName): React.ReactElement => (
    <button key={id} className={`navbtn${page === id ? ' active' : ''}`} onClick={() => go(id)} aria-current={page === id ? 'page' : undefined}>
      <Icon name={icon} size={18} />
      {label}
      {id === 'tasks' && overdue > 0 && <span className="nav-badge" title={`${overdue} overdue`}>{overdue}</span>}
    </button>
  );

  return (
    <DialogProvider>
      <div className="shell">
        <nav className="side" aria-label="Main navigation">
          <div className="brand">
            <BrandMark size={36} />
            <h1>Thronebound</h1>
          </div>
          {MAIN_PAGES.filter((p) => game || (p.id !== 'workshop' && p.id !== 'journey')).map((p) => navButton(p.id, p.label, p.icon))}
          <div className="side-spacer" />
          {next && (
            <button type="button" className="side-card" onClick={() => go('tasks', { kind: 'focus', taskId: next.id })} title="Open this task">
              <span className="label">Next task deadline</span>
              <strong>{next.title}</strong>
              <span className="digits">{formatCompact(taskTiming(next, now).remaining!, true)}</span>
            </button>
          )}
          {navButton('settings', 'Settings', 'sliders')}
        </nav>
        <main className="page" ref={mainRef}>
          {reached && (
            <div className="page-banner">
              <Banner tone="danger" icon="clock" onDismiss={() => setReached(null)}>
                <strong>Time&apos;s up: {reached.title}</strong>
                {reached.missedWhileAway && <small>It passed while Thronebound was closed or the computer was asleep.</small>}
              </Banner>
            </div>
          )}
          {shown === 'home' && <HomePage state={state} go={go} openRoutine={openRoutine} />}
          {shown === 'countdowns' && <CountdownsPage state={state} />}
          {shown === 'tasks' && <TasksPage state={state} intent={intent} onIntentDone={intentDone} />}
          {shown === 'journey' && <JourneyPage state={state} />}
          {shown === 'routines' && <RoutinesPage state={state} focusId={routineId} onFocus={setRoutineId} />}
          {shown === 'widget' && <WidgetPage state={state} />}
          {shown === 'workshop' && <WorkshopPage state={state} />}
          {shown === 'settings' && <SettingsPage state={state} />}
        </main>
        {game && <DeathSequence character={state.character} />}
      </div>
    </DialogProvider>
  );
}
