import { useMemo, useState } from 'react';
import type { Countdown, FieldErrors, Result } from '../../core/types';
import { DAY, HOUR, MINUTE } from '../../core/types';
import { formatDurationShort, parseDurationList } from '../../core/format';
import { Button, Card, Checkbox, Field } from '../ui';
import { DateField, DateShortcuts, TimeField } from '../ui/pickers';

const PRESETS = [7 * DAY, 3 * DAY, DAY, 6 * HOUR, HOUR, 30 * MINUTE, 10 * MINUTE, MINUTE];

interface Props {
  existing?: Countdown;
  systemZone: string;
  defaultThresholds: number[];
  onSubmit: (v: {
    title: string; description: string; localDate: string; localTime: string; timeZone: string; followSystemZone: boolean; notifyBeforeMs: number[];
  }) => Promise<Result<unknown>>;
  onCancel: () => void;
}

export function CountdownForm({ existing, systemZone, defaultThresholds, onSubmit, onCancel }: Props): React.ReactElement {
  const [title, setTitle] = useState(existing?.title ?? '');
  const [description, setDescription] = useState(existing?.description ?? '');
  const [localDate, setLocalDate] = useState(existing?.localDate ?? '');
  const [localTime, setLocalTime] = useState(existing?.localTime ?? '23:59');
  const [timeZone, setTimeZone] = useState(existing?.timeZone ?? systemZone);
  const [follow, setFollow] = useState(existing?.followSystemZone ?? false);
  const initial = existing?.notifyBeforeMs ?? defaultThresholds;
  const [presets, setPresets] = useState<number[]>(initial.filter((t) => PRESETS.includes(t)));
  const [custom, setCustom] = useState(initial.filter((t) => !PRESETS.includes(t)).map(formatDurationShort).join(', '));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [busy, setBusy] = useState(false);

  const zones = useMemo(() => {
    const list = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : [];
    return [...new Set(['UTC', systemZone, timeZone, ...list])];
  }, [systemZone, timeZone]);

  const submit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    const extra = custom.trim() ? parseDurationList(custom) : [];
    if (extra === null) {
      setErrors({ notifyBeforeMs: 'Write custom times like "2d, 90m, 45s".' });
      return;
    }
    setBusy(true);
    const result = await onSubmit({ title, description, localDate, localTime, timeZone, followSystemZone: follow, notifyBeforeMs: [...new Set([...presets, ...extra])].sort((a, b) => b - a) });
    setBusy(false);
    if (!result.ok) setErrors(result.errors);
  };

  return (
    <form className="formpage" onSubmit={submit} noValidate>
      <Card>
        <h2>{existing ? 'Edit countdown' : 'New countdown'}</h2>
        <Field label="Title" error={errors.title}>
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Final Deadline" maxLength={120} autoFocus />
        </Field>
        <div className="grid2">
          <DateField label="Date" value={localDate} onChange={setLocalDate} error={errors.localDate} />
          <TimeField label="Time" value={localTime} onChange={setLocalTime} error={errors.localTime} />
        </div>
        <DateShortcuts zone={timeZone} onPick={(d, t) => { setLocalDate(d); setLocalTime(t); }} onCustom={() => undefined} />
        <Field label="Description (optional)" error={errors.description}>
          <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={2} />
        </Field>
        <details className="adv">
          <summary>Time zone and notifications</summary>
          <div className="adv-body">
            <Field label="Time zone of this deadline" error={errors.timeZone}>
              <select value={timeZone} onChange={(e) => setTimeZone(e.target.value)}>
                {zones.map((z) => <option key={z} value={z}>{z}{z === systemZone ? ' (this computer)' : ''}</option>)}
              </select>
            </Field>
            <Checkbox checked={follow} onChange={setFollow} label="Follow this computer's time zone if I travel" hint="Off keeps the deadline at the same moment everywhere. On keeps the same clock time wherever I am." />
            <fieldset>
              <legend>Notify me when this much time is left</legend>
              <div className="chips">
                {PRESETS.map((p) => (
                  <label key={p} className={`chip${presets.includes(p) ? ' is-on' : ''}`}>
                    <input type="checkbox" checked={presets.includes(p)} onChange={(e) => setPresets(e.target.checked ? [...presets, p] : presets.filter((x) => x !== p))} />
                    {formatDurationShort(p)}
                  </label>
                ))}
              </div>
              <Field label="Custom times" hint="For example 2d, 90m" error={errors.notifyBeforeMs}>
                <input value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="2d, 90m" />
              </Field>
            </fieldset>
          </div>
        </details>
        <div className="actions">
          <Button variant="ghost" onClick={onCancel}>Cancel</Button>
          <Button variant="primary" type="submit" disabled={busy}>{existing ? 'Save changes' : 'Create countdown'}</Button>
        </div>
      </Card>
    </form>
  );
}
