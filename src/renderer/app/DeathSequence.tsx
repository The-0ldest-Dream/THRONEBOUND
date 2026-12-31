import { useEffect, useState } from 'react';
import type { CharacterView } from '../../core/task-types';
import { Button, Icon } from '../ui';

type Phase = 'falling' | 'respawning' | 'ready';

/**
 * The visual consequence. It plays once for each death the user has not seen
 * yet (including ones that happened while the app was closed), then the user
 * acknowledges it and it never plays for that death again.
 */
export function DeathSequence({ character }: { character: CharacterView }): React.ReactElement | null {
  const events = character.pendingEvents;
  const [phase, setPhase] = useState<Phase>('falling');
  const key = events.map((e) => e.id).join(',');
  const strict = events.some((e) => e.mode === 'strict');
  const reduce = typeof document !== 'undefined' && document.documentElement.dataset.reduceMotion === 'true';

  useEffect(() => {
    if (events.length === 0) return;
    if (reduce) {
      setPhase('ready');
      return;
    }
    setPhase('falling');
    const t1 = window.setTimeout(() => setPhase('respawning'), strict ? 2200 : 1300);
    const t2 = window.setTimeout(() => setPhase('ready'), strict ? 4200 : 2500);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, strict, reduce]);

  if (events.length === 0) return null;
  const visualOnly = events.every((e) => e.mode === 'visual');
  const respawn = events.find((e) => e.mode !== 'visual');
  const title = events.length === 1 ? events[0].taskTitle : `${events.length} deadlines passed`;
  const ack = (): void => void window.thronebound.tasks.acknowledge(events.map((e) => e.id));

  return (
    <div className={`death death-${strict ? 'strict' : visualOnly ? 'visual' : 'normal'} phase-${phase}`} role="alertdialog" aria-modal="true" aria-labelledby="death-title">
      <div className="death-vignette" />
      <div className="death-card">
        <div className="death-skull"><Icon name="skull" size={44} /></div>
        <p className="tag">{visualOnly ? 'Deadline missed' : strict ? 'Your character has fallen' : 'You have fallen'}</p>
        <h2 id="death-title">{title}</h2>
        {events.length > 1 && <ul className="death-list">{events.map((e) => <li key={e.id}>{e.taskTitle}</li>)}</ul>}
        {events.some((e) => e.missedWhileAway) && <p className="muted">This happened while Thronebound was closed or the computer was asleep.</p>}
        <div className="death-respawn">
          {phase === 'falling' && <p className="muted">The deadline passed…</p>}
          {phase !== 'falling' && (visualOnly
            ? <p>Visual only. Nothing was reset and no progress was lost.</p>
            : <p><Icon name="flag" size={15} /> {respawn?.respawnCheckpointTitle ? <>Respawned at checkpoint: <strong>{respawn.respawnCheckpointTitle}</strong></> : <>Respawned at the start of the journey</>}</p>)}
          {phase === 'ready' && <p className="muted">Your tasks, history and checkpoints are untouched. You can retry or reschedule the task.</p>}
        </div>
        <Button variant="primary" disabled={phase !== 'ready'} onClick={ack}>{strict ? 'Rise again' : 'Continue'}</Button>
      </div>
    </div>
  );
}
