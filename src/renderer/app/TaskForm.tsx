import { useMemo, useState } from 'react';
import type { AppState } from '../../core/api';
import type { ConsequenceMode } from '../../core/settings';
import { PRIORITIES, type Priority, type Task, type TaskConsequenceMode } from '../../core/task-types';
import { DAY, HOUR, MINUTE, type FieldErrors, type Result } from '../../core/types';
import { depthOf, descendantIds } from '../../core/task-tree';
import { Banner, Button, Card, Field, Segmented, Switch } from '../ui';
import { DateField, DateShortcuts, TimeField } from '../ui/pickers';

const pad = (n: number): string => String(n).padStart(2, '0');
/** Date/time parts as the user's computer shows them. */
const localParts = (d: Date): { date: string; time: string } => ({ date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, time: `${pad(d.getHours())}:${pad(d.getMinutes())}` });

const GRACE_OPTIONS: Array<[number, string]> = [[0, 'No grace period'], [5 * MINUTE, '5 minutes'], [15 * MINUTE, '15 minutes'], [30 * MINUTE, '30 minutes'], [HOUR, '1 hour']];
const MODE_TEXT: Record<ConsequenceMode, string> = {
  visual: 'Shows the fall effect only. Nothing is reset.',
  normal: 'Your character falls and respawns at your latest checkpoint.',
  strict: 'A longer, more dramatic fall, then a respawn at your latest checkpoint. Nothing you have done is lost.',
};

export interface TaskFormValues {
  title: string; description: string; parentId: string | null; dueDate: string | null; dueTime: string | null; dueTimeZone: string | null;
  priority: Priority; effortWeight: number; consequenceMode: TaskConsequenceMode; graceMs: number;
}

interface Props {
  existing?: Task;
  /** Suggest a fresh deadline (used for "Retry" after a missed one). */
  retry?: boolean;
  /** Pre-selected parent when adding a subtask. */
  defaultParentId?: string | null;
  state: AppState;
  systemZone: string;
  onSubmit: (v: TaskFormValues, addAnother: boolean) => Promise<Result<unknown>>;
  onCancel: () => void;
}

export function TaskForm({ existing, retry, defaultParentId, state, systemZone, onSubmit, onCancel }: Props): React.ReactElement {
  const cs = state.settings.app.consequences;
  const suggestion = useMemo(() => localParts(new Date(Date.now() + DAY)), []);
  const [title, setTitle] = useState(existing?.title ?? '');
  const [description, setDescription] = useState(existing?.description ?? '');
  const [parentId, setParentId] = useState<string>(existing?.parentId ?? defaultParentId ?? '');
  const [deadline, setDeadline] = useState(Boolean(existing?.dueDate));
  const [dueDate, setDueDate] = useState(retry ? suggestion.date : existing?.dueDate ?? '');
  const [dueTime, setDueTime] = useState(retry ? existing?.dueTime ?? suggestion.time : existing?.dueTime ?? '18:00');
  const [zone] = useState(existing?.dueTimeZone ?? systemZone);
  const [priority, setPriority] = useState<Priority>(existing?.priority ?? 'normal');
  const [effort, setEffort] = useState(String(existing?.effortWeight ?? 1));
  const [armed, setArmed] = useState((existing?.consequenceMode ?? 'none') !== 'none');
  const [mode, setMode] = useState<ConsequenceMode>(existing && existing.consequenceMode !== 'none' ? existing.consequenceMode : cs.defaultMode);
  const [graceMs, setGraceMs] = useState(existing?.graceMs ?? cs.defaultGraceMs);
  const [customGrace, setCustomGrace] = useState(!GRACE_OPTIONS.some(([ms]) => ms === (existing?.graceMs ?? cs.defaultGraceMs)));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [busy, setBusy] = useState(false);

  const parents = state.tasks
    .filter((t) => t.archivedAt === null && t.id !== existing?.id && !(existing && descendantIds(state.tasks, existing.id).includes(t.id)))
    .map((t) => ({ task: t, depth: depthOf(state.tasks, t.id) }));

  const doSubmit = async (addAnother: boolean): Promise<void> => {
    setBusy(true);
    const result = await onSubmit({
      title, description, parentId: parentId || null,
      dueDate: deadline ? dueDate || null : null, dueTime: deadline ? dueTime || null : null, dueTimeZone: deadline ? zone : null,
      priority, effortWeight: Number(effort), consequenceMode: deadline && armed ? mode : 'none', graceMs: deadline && armed ? graceMs : 0,
    }, addAnother);
    setBusy(false);
    if (!result.ok) setErrors(result.errors);
  };
  const submit = (e: React.FormEvent): void => {
    e.preventDefault();
    void doSubmit(false);
  };

  return (
    <form className="formpage" onSubmit={submit} noValidate>
      <Card>
        <h2>{retry ? 'Retry task' : existing ? 'Edit task' : 'New task'}</h2>
        {retry && <Banner tone="info">This deadline was missed. Choose a new one to try again, or switch the deadline off. The earlier fall stays in the task history.</Banner>}
        <Field label="Title" error={errors.title}><input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Passport application" maxLength={200} autoFocus /></Field>
        <Field label="Description (optional)" error={errors.description}><textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={2} /></Field>

        <div className="grid2">
          <Field label="Priority" error={errors.priority}>
            <Segmented label="Priority" value={priority} onChange={setPriority} options={PRIORITIES.map((p) => ({ value: p, label: p[0].toUpperCase() + p.slice(1) }))} />
          </Field>
          <Field label="Effort weight" hint="1 is a normal task. Bigger tasks move your journey further." error={errors.effortWeight}>
            <input type="number" min={0.1} max={100} step={0.5} value={effort} onChange={(e) => setEffort(e.target.value)} />
          </Field>
        </div>

        <Field label="Part of (optional)" error={errors.parentId}>
          <select value={parentId} onChange={(e) => setParentId(e.target.value)}>
            <option value="">Nothing: a top-level task</option>
            {parents.map(({ task: t, depth }) => <option key={t.id} value={t.id}>{'\u2003'.repeat(depth)}{t.title}</option>)}
          </select>
        </Field>

        <div className="formsection">
          <Switch checked={deadline} onChange={setDeadline} label="Set a deadline" hint="Shows a live countdown on the task." />
          {deadline && (
            <>
              <div className="grid2">
                <DateField label="Date" value={dueDate} onChange={setDueDate} error={errors.dueDate} />
                <TimeField label="Time" value={dueTime} onChange={setDueTime} error={errors.dueTime} />
              </div>
              <DateShortcuts zone={zone} onPick={(d, t) => { setDueDate(d); setDueTime(t); }} onCustom={() => undefined} />
              <p className="muted small">Time zone: {zone}</p>
            </>
          )}
        </div>

        {cs && state.settings.app.gameMode && <div className="formsection">
          <Switch checked={deadline && armed} disabled={!deadline} onChange={setArmed} label="Character consequence if missed" hint={deadline ? 'Off by default. Nothing happens to your character unless you switch this on.' : 'Add a deadline first. Tasks without a deadline never have consequences.'} />
          {errors.consequenceMode && <p className="field-error" role="alert">{errors.consequenceMode}</p>}
          {deadline && armed && (
            <>
              {!cs.enabled && <Banner tone="info">Consequences are switched off in Settings, so a missed deadline will only be marked overdue.</Banner>}
              <div className="grid2">
                <Field label="Mode" hint={MODE_TEXT[mode]}>
                  <select value={mode} onChange={(e) => setMode(e.target.value as ConsequenceMode)}>
                    <option value="visual">Visual only</option>
                    <option value="normal">Normal</option>
                    <option value="strict">Strict</option>
                  </select>
                </Field>
                <Field label="Grace period" hint="The fall only happens once the deadline plus this time has passed. The task is overdue from the deadline." error={errors.graceMs}>
                  <select value={customGrace ? 'custom' : String(graceMs)} onChange={(e) => (e.target.value === 'custom' ? setCustomGrace(true) : (setCustomGrace(false), setGraceMs(Number(e.target.value))))}>
                    {GRACE_OPTIONS.map(([ms, label]) => <option key={ms} value={ms}>{label}</option>)}
                    <option value="custom">Custom…</option>
                  </select>
                  {customGrace && (
                    <input type="number" min={0} max={10080} value={Math.round(graceMs / MINUTE)} aria-label="Custom grace period in minutes" onChange={(e) => setGraceMs(Math.max(0, Math.round(Number(e.target.value) || 0)) * MINUTE)} />
                  )}
                  {customGrace && <small>minutes (up to 7 days)</small>}
                </Field>
              </div>
            </>
          )}
        </div>}

        <div className="actions">
          <Button variant="ghost" onClick={onCancel}>Cancel</Button>
          {!existing && <Button disabled={busy} onClick={() => void doSubmit(true)}>Create and add another</Button>}
          <Button variant="primary" type="submit" disabled={busy}>{retry ? 'Retry task' : existing ? 'Save changes' : 'Create task'}</Button>
        </div>
      </Card>
    </form>
  );
}
