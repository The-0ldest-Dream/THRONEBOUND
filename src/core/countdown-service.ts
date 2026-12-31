import type { DeadlineSource, TrackedDeadline } from './clock';
import { resolveWallClock } from './timezone';
import type { CountdownRepository } from './repository';
import { mergePatch, validateCountdownFields } from './validation';
import type { Countdown, CountdownEvent, CountdownInput, CountdownPatch, Result } from './types';

export interface ServiceDeps {
  now: () => number;
  newId: () => string;
  systemZone: () => string;
}

/** Business rules for countdowns. No Electron, no UI. */
export class CountdownService {
  private changeListeners = new Set<() => void>();

  constructor(
    private readonly repo: CountdownRepository,
    private readonly deps: ServiceDeps,
  ) {}

  onChanged(fn: () => void): () => void {
    this.changeListeners.add(fn);
    return () => this.changeListeners.delete(fn);
  }

  private changed(): void {
    for (const fn of this.changeListeners) fn();
  }

  list(): Countdown[] {
    return this.repo.list();
  }

  history(id: string): CountdownEvent[] {
    return this.repo.listEvents(id, 200);
  }

  create(input: CountdownInput): Result<Countdown> {
    const now = this.deps.now();
    const v = validateCountdownFields(input, { now, systemZone: this.deps.systemZone(), requireFuture: true });
    if (!v.ok) return v;
    const c: Countdown = {
      id: this.deps.newId(),
      ...v.value,
      isPrimary: false,
      createdAt: now,
      updatedAt: now,
      reachedAt: null,
      archivedAt: null,
    };
    this.repo.transaction(() => {
      this.repo.insert(c);
      this.repo.addEvent(c.id, now, 'created', { targetTimestamp: c.targetTimestamp });
      const hasPrimary = this.repo.list().some((x) => x.isPrimary && x.archivedAt === null);
      if (input.makePrimary || !hasPrimary) this.promote(c.id, now);
    });
    this.changed();
    return { ok: true, value: this.repo.get(c.id)! };
  }

  update(id: string, patch: CountdownPatch): Result<Countdown> {
    const existing = this.repo.get(id);
    if (!existing) return { ok: false, errors: { id: 'That countdown no longer exists.' } };
    const now = this.deps.now();
    const merged = mergePatch(existing, patch);
    const targetInputChanged =
      merged.localDate !== existing.localDate || merged.localTime !== existing.localTime || merged.timeZone !== existing.timeZone;
    const v = validateCountdownFields(merged, { now, systemZone: this.deps.systemZone(), requireFuture: targetInputChanged });
    if (!v.ok) return v;

    const targetChanged = v.value.targetTimestamp !== existing.targetTimestamp;
    const next: Countdown = {
      ...existing,
      ...v.value,
      // When the wall-clock inputs are untouched keep the stored instant exactly.
      targetTimestamp: targetInputChanged ? v.value.targetTimestamp : existing.targetTimestamp,
      updatedAt: now,
      reachedAt: targetChanged ? null : existing.reachedAt,
    };
    this.repo.transaction(() => {
      this.repo.update(next);
      if (targetChanged) {
        this.repo.clearFiredThresholds(id);
        this.repo.addEvent(id, now, 'retargeted', {
          previousTargetTimestamp: existing.targetTimestamp,
          targetTimestamp: next.targetTimestamp,
          reason: 'user',
        });
      } else {
        this.repo.addEvent(id, now, 'edited', {});
      }
    });
    this.changed();
    return { ok: true, value: this.repo.get(id)! };
  }

  setPrimary(id: string): Result<Countdown> {
    const c = this.repo.get(id);
    if (!c || c.archivedAt !== null) return { ok: false, errors: { id: 'Only active countdowns can be the primary one.' } };
    this.repo.transaction(() => this.promote(id, this.deps.now()));
    this.changed();
    return { ok: true, value: this.repo.get(id)! };
  }

  archive(id: string): Result<Countdown> {
    const c = this.repo.get(id);
    if (!c) return { ok: false, errors: { id: 'That countdown no longer exists.' } };
    const now = this.deps.now();
    this.repo.transaction(() => {
      this.repo.update({ ...c, archivedAt: c.archivedAt ?? now, isPrimary: false, updatedAt: now });
      if (c.isPrimary) this.repo.setPrimary(null);
      this.repo.addEvent(id, now, 'archived');
      this.ensurePrimary(now);
    });
    this.changed();
    return { ok: true, value: this.repo.get(id)! };
  }

  restore(id: string): Result<Countdown> {
    const c = this.repo.get(id);
    if (!c) return { ok: false, errors: { id: 'That countdown no longer exists.' } };
    const now = this.deps.now();
    this.repo.transaction(() => {
      this.repo.update({ ...c, archivedAt: null, updatedAt: now });
      this.repo.addEvent(id, now, 'restored');
      this.ensurePrimary(now);
    });
    this.changed();
    return { ok: true, value: this.repo.get(id)! };
  }

  /** History is kept for archived countdowns; only those can be deleted for good. */
  remove(id: string): Result<true> {
    const c = this.repo.get(id);
    if (!c) return { ok: false, errors: { id: 'That countdown no longer exists.' } };
    if (c.archivedAt === null) return { ok: false, errors: { id: 'Archive a countdown before deleting it.' } };
    this.repo.delete(id);
    this.changed();
    return { ok: true, value: true };
  }

  private promote(id: string, now: number): void {
    this.repo.setPrimary(id);
    this.repo.addEvent(id, now, 'primary');
  }

  /** If nothing is primary, pick the nearest active countdown that has not been reached. */
  private ensurePrimary(now: number): void {
    const all = this.repo.list().filter((c) => c.archivedAt === null);
    if (all.some((c) => c.isPrimary)) return;
    const pick =
      all.filter((c) => c.targetTimestamp > now).sort((a, b) => a.targetTimestamp - b.targetTimestamp)[0] ??
      all.sort((a, b) => b.targetTimestamp - a.targetTimestamp)[0];
    if (pick) this.promote(pick.id, now);
  }

  /** Adapter that lets DeadlineClock watch countdowns. */
  asDeadlineSource(): DeadlineSource {
    return {
      kind: 'countdown',
      listTracked: (): TrackedDeadline[] =>
        this.repo
          .list()
          .filter((c) => c.archivedAt === null)
          .map((c) => ({
            id: c.id,
            targetTimestamp: c.targetTimestamp,
            thresholdsMs: c.notifyBeforeMs,
            firedThresholdsMs: this.repo.getFiredThresholds(c.id),
            reachedAt: c.reachedAt,
          })),
      markReached: (id, at) => {
        const did = this.repo.markReached(id, at);
        if (did) {
          this.repo.addEvent(id, at, 'reached');
          this.changed();
        }
        return did;
      },
      markThresholdFired: (id, thresholdMs, at) => {
        const did = this.repo.markThresholdFired(id, thresholdMs, at);
        if (did) this.repo.addEvent(id, at, 'threshold', { thresholdMs });
        return did;
      },
      onSystemZoneChanged: (zone, now) => {
        let any = false;
        for (const c of this.repo.list()) {
          if (c.archivedAt !== null || !c.followSystemZone || c.timeZone === zone || c.reachedAt !== null) continue;
          const target = resolveWallClock(c.localDate, c.localTime, zone).timestamp;
          this.repo.update({ ...c, timeZone: zone, targetTimestamp: target, updatedAt: now });
          this.repo.addEvent(c.id, now, 'retargeted', {
            previousTargetTimestamp: c.targetTimestamp,
            targetTimestamp: target,
            reason: 'zone-change',
            zone,
          });
          any = true;
        }
        if (any) this.changed();
      },
    };
  }
}
