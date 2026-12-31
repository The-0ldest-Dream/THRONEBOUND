import { useEffect, useState } from 'react';
import type { AppState } from '../../core/api';
import { describeSchedule, runState, streak, type RoutineInput, type RoutineView, type ScheduleType } from '../../core/routines';
import { Badge, Banner, Button, Card, Checkbox, EmptyState, Field, Icon, IconButton, PageHeader, useConfirm } from '../ui';
import { formatDate, formatTime, weekdayOf } from '../../core/datetime';
import { displayFormats } from '../ui/formats';
import { TimeField } from '../ui/pickers';
import { ENVIRONMENTS, FOES, Foe, Portal, Scene, glowOf } from './art';
import { useAsset } from './AssetSprite';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const progressOf = (r: RoutineView): { done: number; total: number } => ({ done: r.today?.items.filter((i) => i.done).length ?? 0, total: r.today?.items.length ?? r.items.length });

/** One routine's steps for today. Every place that shows them ticks the same record. */
export function TodayChecklist({ routine: r, onOpen, selected = false }: { routine: RoutineView; onOpen?: () => void; selected?: boolean }): React.ReactElement {
  const { done, total } = progressOf(r);
  return (
    <section className={`todaygroup${selected ? ' is-selected' : ''}${done === total ? ' is-done' : ''}`} data-routine={r.id}>
      <header>
        {onOpen ? <button type="button" className="linktitle" onClick={onOpen}>{r.name}</button> : <h3>{r.name}</h3>}
        {r.time && <small>{formatTime(r.time, displayFormats().timeFormat)}</small>}
        <span className="grow" />
        <span className="muted count">{done} done · {total - done} left</span>
      </header>
      <div className="journey-bar"><span style={{ width: `${total ? (done / total) * 100 : 0}%` }} /></div>
      <ul className="mini">
        {r.today?.items.map((i) => <li key={i.itemId}><Checkbox checked={i.done} onChange={(v) => void window.thronebound.routines.check(r.id, i.itemId, v)} label={<span className={i.done ? 'ticked' : ''}>{i.title}</span>} /></li>)}
      </ul>
    </section>
  );
}

export function RoutinesPage({ state, focusId, onFocus }: { state: AppState; focusId: string | null; onFocus: (id: string | null) => void }): React.ReactElement {
  const game = state.settings.app.gameMode;
  const api = window.thronebound.routines;
  const confirm = useConfirm();
  const [editing, setEditing] = useState<RoutineView | 'new' | null>(null);
  const [roomId, setRoomId] = useState<string | null>(null);
  const room = game ? state.routines.find((r) => r.id === roomId) : undefined;
  const today = state.routines.filter((r) => r.today && !r.paused);
  const focused = state.routines.find((r) => r.id === focusId);

  useEffect(() => {
    if (focusId) document.querySelector(`.todaypane [data-routine="${focusId}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [focusId]);

  if (editing) return <div className="stack"><RoutineForm key={editing === 'new' ? 'new' : editing.id} state={state} existing={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} /></div>;
  if (room) return <RoutineRoom routine={room} state={state} onBack={() => setRoomId(null)} />;

  return (
    <div className="stack routinepage">
      <PageHeader title="Routines" subtitle="Tick off today on the left. Every routine you have is on the right." actions={<Button variant="primary" icon="plus" onClick={() => setEditing('new')}>New routine</Button>} />
      <div className="routinesplit">
        <Card className="todaypane routine-list">
          <h3>Today&apos;s routines</h3>
          {focused && !today.includes(focused) && (
            <section className="todaygroup is-selected">
              <header><h3>{focused.name}</h3></header>
              <p className="muted">{focused.paused ? 'Paused.' : `Not scheduled today. Next: ${focused.nextDate ? formatDate(focused.nextDate, displayFormats().dateFormat) : 'none'}.`}</p>
              <ul className="steps">{focused.items.map((i) => <li key={i.id}>{i.title}</li>)}</ul>
            </section>
          )}
          {today.map((r) => <TodayChecklist key={r.id} routine={r} selected={r.id === focusId} />)}
          {today.length === 0 && <EmptyState icon="check" title="Nothing scheduled today">{state.routines.length ? 'Enjoy the rest, or pick a routine on the right to see its steps.' : 'Create a routine and its steps appear here on the days you choose.'}</EmptyState>}
        </Card>

        <div className="allpane">
          <h3>All routines ({state.routines.length})</h3>
          <ul className="list">
            {state.routines.map((r) => {
              const p = progressOf(r);
              const n = streak(r, state.today);
              return (
                <Card as="li" key={r.id} className={`routinecard${r.paused ? ' is-paused' : ''}${r.id === focusId ? ' is-selected' : ''}`}>
                  <button type="button" className="rc-select" onClick={() => onFocus(r.id)}>
                    <span className="grow"><h3>{r.name}</h3><small>{describeSchedule(r.schedule)}</small></span>
                    {r.paused ? <Badge>Paused</Badge> : r.today ? <Badge tone={p.done === p.total ? 'success' : 'accent'}>{p.done} / {p.total}</Badge> : <Badge>Not today</Badge>}
                  </button>
                  <div className="history-strip" aria-label="Recent days">
                    {r.history.slice(0, 13).reverse().concat(r.today ? [r.today] : []).map((run) => {
                      const s = runState(run, state.today);
                      return <span key={run.date} className={`day-dot is-${s}`} title={`${formatDate(run.date, displayFormats().dateFormat)}: ${run.items.filter((i) => i.done).length} of ${run.items.length}${s === 'missed' ? ' (missed)' : ''}`} />;
                    })}
                    {n > 1 && <small>{n} in a row</small>}
                  </div>
                  <div className="rc-actions">
                    {game
                      ? <Button size="sm" icon="sword" disabled={!r.today || r.paused} onClick={() => setRoomId(r.id)}>Enter portal</Button>
                      : <Button size="sm" onClick={() => onFocus(r.id)}>Open checklist</Button>}
                    <span className="grow" />
                    <Button size="sm" variant="ghost" onClick={() => void api.pause(r.id, !r.paused)}>{r.paused ? 'Resume' : 'Pause'}</Button>
                    <IconButton icon="edit" label={`Edit ${r.name}`} onClick={() => setEditing(r)} />
                    <IconButton icon="trash" label={`Delete ${r.name}`} onClick={async () => {
                      if (await confirm({ title: `Delete “${r.name}”?`, message: 'The routine and its whole history are removed for good. Pause it to keep the history.', confirmLabel: 'Delete permanently', tone: 'danger' })) await api.remove(r.id);
                    }} />
                  </div>
                </Card>
              );
            })}
          </ul>
        </div>
      </div>
    </div>
  );
}

/** Today's checklist: inside its environment in Game Mode, as a plain card otherwise. */
function RoutineRoom({ routine: r, state, onBack }: { routine: RoutineView; state: AppState; onBack: () => void }): React.ReactElement {
  const game = state.settings.app.gameMode;
  const still = document.documentElement.dataset.reduceMotion === 'true';
  const [arriving, setArriving] = useState(game && !still);
  useEffect(() => {
    if (!arriving) return;
    const t = window.setTimeout(() => setArriving(false), 750);
    return () => window.clearTimeout(t);
  }, [arriving]);
  const custom = useAsset(r.environment.startsWith('asset:') ? r.environment.slice(6) : null);
  const foe = useAsset(r.foe?.startsWith('asset:') ? r.foe.slice(6) : null);
  const { done, total } = progressOf(r);
  const complete = total > 0 && done === total;

  const list = (
    <Card className="routine-list">
      <div className="rc-head"><h3>{complete ? 'Routine complete' : 'Today'}</h3><Badge tone={complete ? 'success' : 'accent'}>{done} / {total}</Badge></div>
      <div className="journey-bar"><span style={{ width: `${total ? (done / total) * 100 : 0}%` }} /></div>
      <ul className="mini">
        {r.today?.items.map((i) => <li key={i.itemId}><Checkbox checked={i.done} onChange={(v) => void window.thronebound.routines.check(r.id, i.itemId, v)} label={<span className={i.done ? 'ticked' : ''}>{i.title}</span>} /></li>)}
      </ul>
      {!r.today && <p className="muted">Nothing scheduled today.</p>}
    </Card>
  );

  return (
    <div className="stack wide">
      <PageHeader title={r.name} subtitle={r.description || describeSchedule(r.schedule)} actions={<Button onClick={onBack}>{game ? 'Return through the portal' : 'Back to routines'}</Button>} />
      {!game ? list : (
        <div className={`room${complete ? ' is-complete' : ''}`} style={{ ['--glow' as string]: glowOf(r.environment) }}>
          {custom ? <img className="scene" src={custom.src} alt="" /> : <Scene id={r.environment} />}
          {arriving ? (
            <div className="arrival" aria-live="polite"><Portal glow={glowOf(r.environment)} size={260} /></div>
          ) : (
            <>
              {list}
              <div className="room-side">
                {r.foe && <div className="foe-wrap" style={{ opacity: complete ? 0 : 1 - (done / Math.max(1, total)) * 0.7 }} data-testid="foe">{foe ? <img src={foe.src} width={130} alt={foe.asset.name} /> : <Foe id={r.foe} />}</div>}
                {complete && <div className="victory" role="status"><Icon name="check" size={30} /><span>Well done</span></div>}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function RoutineForm({ state, existing, onClose }: { state: AppState; existing?: RoutineView; onClose: () => void }): React.ReactElement {
  const game = state.settings.app.gameMode;
  const [name, setName] = useState(existing?.name ?? '');
  const [description, setDescription] = useState(existing?.description ?? '');
  const [items, setItems] = useState<Array<{ id?: string; title: string }>>(existing?.items ?? [{ title: '' }]);
  const [type, setType] = useState<ScheduleType>(existing?.schedule.type ?? 'daily');
  const [days, setDays] = useState<number[]>(existing?.schedule.days.length ? existing.schedule.days : [weekdayOf(state.today)]);
  const [every, setEvery] = useState(existing?.schedule.every ?? 2);
  const [time, setTime] = useState(existing?.time ?? '');
  const [reminder, setReminder] = useState(existing?.reminder ?? false);
  const [environment, setEnvironment] = useState(existing?.environment ?? 'sunrise-temple');
  const [foe, setFoe] = useState(existing?.foe ?? '');
  const [assets, setAssets] = useState<Array<{ id: string; name: string; category: string }>>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  useEffect(() => void window.thronebound.assets.list().then(setAssets), []);

  const submit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    const input: RoutineInput = { name, description, items, schedule: { type, days: type === 'weekly' ? days.slice(0, 1) : days, every }, time: time || null, reminder, environment, foe: foe || null };
    const r = await window.thronebound.routines.save(input, existing?.id);
    if (r.ok) onClose();
    else setErrors(r.errors);
  };
  const setItem = (i: number, title: string): void => setItems(items.map((x, j) => (j === i ? { ...x, title } : x)));

  return (
    <form className="formpage" onSubmit={submit} noValidate>
      <Card>
        <h2>{existing ? 'Edit routine' : 'New routine'}</h2>
        <Field label="Name" error={errors.name}><input value={name} onChange={(e) => setName(e.target.value)} placeholder="Morning routine" maxLength={80} autoFocus /></Field>
        <Field label="Description (optional)"><input value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
        <div className="field">
          <span className="field-label">Steps</span>
          {items.map((it, i) => (
            <div className="step-row" key={it.id ?? i}>
              <input value={it.title} aria-label={`Step ${i + 1}`} placeholder={`Step ${i + 1}`} autoFocus={i > 0 && !it.title} onChange={(e) => setItem(i, e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); setItems([...items, { title: '' }]); } }} />
              <IconButton icon="close" label={`Remove step ${i + 1}`} disabled={items.length === 1} onClick={() => setItems(items.filter((_, j) => j !== i))} />
            </div>
          ))}
          <Button size="sm" variant="ghost" icon="plus" onClick={() => setItems([...items, { title: '' }])}>Add step</Button>
          {errors.items && <span className="field-error" role="alert">{errors.items}</span>}
        </div>
        <div className="grid2">
          <Field label="Repeats" error={errors.schedule}>
            <select value={type} onChange={(e) => setType(e.target.value as ScheduleType)}>
              <option value="daily">Every day</option>
              <option value="weekdays">Selected weekdays</option>
              <option value="weekly">Once a week</option>
              <option value="interval">Every few days</option>
            </select>
          </Field>
          {type === 'interval' && <Field label="Days between"><input type="number" min={1} max={365} value={every} onChange={(e) => setEvery(Number(e.target.value))} /></Field>}
        </div>
        {(type === 'weekdays' || type === 'weekly') && (
          <div className="chips" role="group" aria-label="Days">
            {[1, 2, 3, 4, 5, 6, 0].map((d) => {
              const on = type === 'weekly' ? days[0] === d : days.includes(d);
              return <button key={d} type="button" className={`chip${on ? ' is-on' : ''}`} aria-pressed={on} onClick={() => setDays(type === 'weekly' ? [d] : on ? days.filter((x) => x !== d) : [...days, d])}>{DAYS[d]}</button>;
            })}
          </div>
        )}
        <div className="grid2">
          <TimeField label="Preferred time (optional)" value={time} onChange={(v) => { setTime(v); if (!v) setReminder(false); }} error={errors.time} />
          <Checkbox checked={reminder} disabled={!time} onChange={setReminder} label="Remind me then" />
        </div>
        {game && (
          <div className="grid2">
            <Field label="Environment behind the portal">
              <select value={environment} onChange={(e) => setEnvironment(e.target.value)}>
                {ENVIRONMENTS.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
                {assets.filter((a) => a.category === 'environment').map((a) => <option key={a.id} value={`asset:${a.id}`}>{a.name} (yours)</option>)}
              </select>
            </Field>
            <Field label="Foe (optional)" hint="Fades as you tick off steps.">
              <select value={foe} onChange={(e) => setFoe(e.target.value)}>
                <option value="">None</option>
                {FOES.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                {assets.filter((a) => a.category === 'enemy' || a.category === 'obstacle').map((a) => <option key={a.id} value={`asset:${a.id}`}>{a.name} (yours)</option>)}
              </select>
            </Field>
          </div>
        )}
        {errors.name && <Banner tone="danger">Please fix the highlighted fields.</Banner>}
        <div className="actions"><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" type="submit">{existing ? 'Save changes' : 'Create routine'}</Button></div>
      </Card>
    </form>
  );
}
