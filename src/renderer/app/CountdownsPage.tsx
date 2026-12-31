import { useState } from 'react';
import { getSystemTimeZone } from '../../core/timezone';
import type { AppState } from '../../core/api';
import { evaluateCountdown } from '../../core/deadline-engine';
import { formatCompact, formatInline, formatOverdue } from '../../core/format';
import type { Countdown, CountdownEvent } from '../../core/types';
import { useNow } from '../shared/hooks';
import { Badge, Banner, Button, Card, EmptyState, IconButton, PageHeader, useConfirm } from '../ui';
import { fmtDateTime, fmtWall } from '../ui/formats';
import { CountdownForm } from './CountdownForm';

const fmtDate = (c: Countdown): string => `${fmtWall(c.localDate, c.localTime)} (${c.timeZone})`;

export function CountdownsPage({ state }: { state: AppState }): React.ReactElement {
  const now = useNow();
  const api = window.thronebound;
  const confirm = useConfirm();
  const [editing, setEditing] = useState<Countdown | 'new' | null>(null);
  const [history, setHistory] = useState<{ title: string; events: CountdownEvent[] } | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const active = state.countdowns.filter((c) => c.archivedAt === null).sort((a, b) => a.targetTimestamp - b.targetTimestamp);
  const archived = state.countdowns.filter((c) => c.archivedAt !== null);
  const primary = active.find((c) => c.isPrimary);
  const run = async (p: Promise<{ ok: boolean; errors?: Record<string, string> }>): Promise<void> => {
    const r = await p;
    setMessage(r.ok ? null : Object.values(r.errors ?? {})[0] ?? 'Something went wrong.');
  };

  if (editing) {
    return (
      <div className="stack">
        <CountdownForm
          existing={editing === 'new' ? undefined : editing}
          systemZone={getSystemTimeZone()}
          defaultThresholds={state.settings.app.notifications.defaultThresholdsMs}
          onCancel={() => setEditing(null)}
          onSubmit={async (v) => {
            const r = editing === 'new' ? await api.countdowns.create(v) : await api.countdowns.update(editing.id, v);
            if (r.ok) setEditing(null);
            return r;
          }}
        />
      </div>
    );
  }

  return (
    <div className="stack">
      <PageHeader title="Countdowns" subtitle="The moments that matter. The one marked for your desktop is the widget in the corner of your screen." actions={<Button variant="primary" icon="plus" onClick={() => setEditing('new')}>New countdown</Button>} />
      {message && <Banner tone="danger" onDismiss={() => setMessage(null)}>{message}</Banner>}

      {primary ? <Hero c={primary} now={now} onEdit={() => setEditing(primary)} /> : (
        <EmptyState icon="hourglass" title="No countdown yet" action={<Button variant="primary" icon="plus" onClick={() => setEditing('new')}>Create your first countdown</Button>}>
          Set a date and time and it appears in the top-right corner of your desktop, counting down to the second.
        </EmptyState>
      )}

      {active.some((c) => !c.isPrimary) && (
        <ul className="list">
          {active.filter((c) => !c.isPrimary).map((c) => (
            <Row key={c.id} c={c} now={now}>
              <Button size="sm" variant="ghost" onClick={() => void run(api.countdowns.setPrimary(c.id))}>Show on desktop</Button>
              <IconButton icon="edit" label="Edit" onClick={() => setEditing(c)} />
              <IconButton icon="archive" label="Archive" onClick={() => void run(api.countdowns.archive(c.id))} />
            </Row>
          ))}
        </ul>
      )}

      {archived.length > 0 && (
        <section className="stack tight">
          <Button variant="ghost" size="sm" icon="archive" onClick={() => setShowArchived(!showArchived)} aria-expanded={showArchived}>
            {showArchived ? 'Hide' : 'Show'} archived ({archived.length})
          </Button>
          {showArchived && (
            <ul className="list">
              {archived.map((c) => (
                <Row key={c.id} c={c} now={now}>
                  <IconButton icon="clock" label="History" onClick={async () => setHistory({ title: c.title, events: await api.countdowns.history(c.id) })} />
                  <IconButton icon="restore" label="Restore" onClick={() => void run(api.countdowns.restore(c.id))} />
                  <IconButton
                    icon="trash"
                    label="Delete forever"
                    onClick={async () => {
                      if (await confirm({ title: 'Delete this countdown?', message: `"${c.title}" and its history will be removed permanently.`, confirmLabel: 'Delete forever', tone: 'danger' })) void run(api.countdowns.remove(c.id));
                    }}
                  />
                </Row>
              ))}
            </ul>
          )}
        </section>
      )}

      {history && (
        <Card>
          <h3>History: {history.title}</h3>
          <ul className="history">
            {history.events.map((e) => <li key={e.id}><time>{fmtDateTime(e.at)}</time><span>{e.kind}</span></li>)}
          </ul>
          <Button variant="ghost" size="sm" onClick={() => setHistory(null)}>Close</Button>
        </Card>
      )}
    </div>
  );
}

function Hero({ c, now, onEdit }: { c: Countdown; now: number; onEdit: () => void }): React.ReactElement {
  const v = evaluateCountdown(c, now);
  return (
    <Card className={`hero urgency-${v.urgency}`}>
      <div className="herohead">
        <div>
          <span className="tag">On your desktop</span>
          <h3>{c.title}</h3>
        </div>
        <IconButton icon="edit" label="Edit countdown" onClick={onEdit} />
      </div>
      <div className="herotime digits" aria-label={v.status === 'reached' ? "Time's up" : formatInline(v.remaining)}>
        {v.status === 'reached' ? "TIME'S UP" : formatInline(v.remaining)}
      </div>
      <p className="muted">
        {v.status === 'reached' ? `Reached ${formatOverdue(v.remaining.overdueMs)} ago. ` : ''}
        Target {fmtDate(c)}
        {c.description ? ` · ${c.description}` : ''}
      </p>
    </Card>
  );
}

function Row({ c, now, children }: { c: Countdown; now: number; children: React.ReactNode }): React.ReactElement {
  const v = evaluateCountdown(c, now);
  return (
    <li className={`row-item urgency-${v.urgency}`}>
      <div className="grow">
        <strong>{c.title}</strong>
        <small>{fmtDate(c)}</small>
      </div>
      {v.remaining.reached ? <Badge tone="danger" icon="clock">Passed {formatOverdue(v.remaining.overdueMs)} ago</Badge> : <span className="digits countdown-small">{formatCompact(v.remaining, true)}</span>}
      <div className="rowactions">{children}</div>
    </li>
  );
}
