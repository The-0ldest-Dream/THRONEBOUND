import { useCallback, useEffect, useState } from 'react';
import type { BackupItem } from '../../core/api';
import { fmtDateTime } from '../ui/formats';
import { Badge, Banner, Button, Card, EmptyState, SectionTitle, useConfirm } from '../ui';

const KIND = { auto: 'Automatic', manual: 'Manual', 'pre-restore': 'Before a restore' } as const;

/** Backups, restore, export and import. Lives inside Settings under "Data & backups". */
export function DataAndBackups(): React.ReactElement {
  const api = window.thronebound.backups;
  const confirm = useConfirm();
  const [items, setItems] = useState<BackupItem[]>([]);
  const [msg, setMsg] = useState<{ tone: 'info' | 'danger' | 'success'; text: string } | null>(null);
  const refresh = useCallback(() => void api.list().then(setItems), [api]);
  useEffect(refresh, [refresh]);

  return (
    <Card id="data-backups" className="settings-section">
      <SectionTitle hint="Your data is backed up automatically once a day, keeping the last 14. Restoring never deletes anything: your current data is saved first.">Data &amp; backups</SectionTitle>
      {msg && <Banner tone={msg.tone} onDismiss={() => setMsg(null)}>{msg.text}</Banner>}
      <div className="actions start wrap">
        <Button variant="primary" icon="shield" onClick={async () => { const b = await api.create(); setMsg(b ? { tone: 'success', text: 'Backup saved.' } : { tone: 'danger', text: 'The backup could not be saved.' }); refresh(); }}>Create a backup now</Button>
        <Button icon="upload" onClick={async () => { const r = await api.exportTo(); setMsg({ tone: r.ok ? 'success' : 'info', text: r.message }); }}>Export data…</Button>
        <Button icon="download" onClick={async () => { const r = await api.importFrom(); if (!r.ok) setMsg({ tone: 'info', text: r.message }); }}>Import data…</Button>
        <Button variant="ghost" icon="folder" onClick={() => api.openFolder()}>Open backup folder</Button>
      </div>
      <p className="muted small">Export saves everything (countdowns, tasks, checkpoints and settings) to one file you can keep or move to another computer.</p>
      {items.length === 0 ? (
        <EmptyState icon="shield" title="No backups yet">The first automatic backup is taken the next time Thronebound starts.</EmptyState>
      ) : (
        <ul className="list">
          {items.map((b) => (
            <li key={b.name} className="row-item">
              <div className="grow">
                <strong>{fmtDateTime(b.createdAt)}</strong>
                <small>{(b.sizeBytes / 1024).toFixed(0)} KB</small>
              </div>
              <Badge tone={b.kind === 'manual' ? 'accent' : 'neutral'}>{KIND[b.kind]}</Badge>
              <Button size="sm" icon="restore" onClick={async () => {
                if (!(await confirm({ title: 'Restore this backup?', message: 'Thronebound restarts with this backup. Your current data is saved first, so this can be undone.', confirmLabel: 'Restore and restart' }))) return;
                const r = await api.restore(b.name);
                if (!r.ok) setMsg({ tone: 'danger', text: r.message });
              }}>Restore</Button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
