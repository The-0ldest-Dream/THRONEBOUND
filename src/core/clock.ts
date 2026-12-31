/**
 * DeadlineClock: the main-process watcher that fires "reached" and
 * "threshold" events exactly once per deadline.
 *
 * It does NOT hold the displayed time. Renderers compute what they display
 * from absolute timestamps. This class only decides *when something needs to
 * happen* and records that it happened (in the source, which persists it).
 *
 * Sources are pluggable: countdowns today, task deadlines in stage 3.
 */

export interface TrackedDeadline {
  id: string;
  targetTimestamp: number;
  thresholdsMs: number[];
  firedThresholdsMs: number[];
  reachedAt: number | null;
}

export interface DeadlineSource {
  readonly kind: string;
  listTracked(): TrackedDeadline[];
  /** Persist "reached". Must return true only for the call that made the change. */
  markReached(id: string, at: number): boolean;
  /** Persist "threshold fired". Must return true only for the call that made the change. */
  markThresholdFired(id: string, thresholdMs: number, at: number): boolean;
  onSystemZoneChanged?(zone: string, now: number): void;
}

export interface ReachedEvent {
  sourceKind: string;
  id: string;
  targetTimestamp: number;
  observedAt: number;
  lateMs: number;
  /** The target passed while the app was closed/asleep rather than being watched live. */
  missedWhileAway: boolean;
}

export interface ThresholdEvent {
  sourceKind: string;
  id: string;
  thresholdMs: number;
  remainingMs: number;
  observedAt: number;
  /** Looser thresholds that were also crossed (e.g. while asleep) but not announced separately. */
  skippedThresholdsMs: number[];
}

export type ResyncReason = 'start' | 'resume' | 'time-jump' | 'zone-change';

export interface ClockEvents {
  reached: ReachedEvent;
  threshold: ThresholdEvent;
  resync: { reason: ResyncReason; at: number };
}

export interface ClockDeps {
  now: () => number;
  setTimeout: (fn: () => void, ms: number) => unknown;
  clearTimeout: (handle: unknown) => void;
  systemZone: () => string;
  onError?: (err: unknown) => void;
}

export interface ClockOptions {
  /** Longest the watcher sleeps before re-checking (also bounds clock-change detection). */
  maxSleepMs?: number;
  /** A timer firing this much earlier/later than planned counts as a clock jump. */
  jumpToleranceMs?: number;
  /** A deadline passed by more than this before we noticed => "missed while away". */
  missedToleranceMs?: number;
}

type Listener<K extends keyof ClockEvents> = (e: ClockEvents[K]) => void;

export class DeadlineClock {
  private timer: unknown = null;
  private running = false;
  private plannedFireAt = 0;
  private lastZone: string;
  private listeners: { [K in keyof ClockEvents]: Set<Listener<K>> } = {
    reached: new Set(),
    threshold: new Set(),
    resync: new Set(),
  };
  private readonly maxSleepMs: number;
  private readonly jumpToleranceMs: number;
  private readonly missedToleranceMs: number;

  constructor(
    private readonly sources: DeadlineSource[],
    private readonly deps: ClockDeps,
    opts: ClockOptions = {},
  ) {
    this.maxSleepMs = opts.maxSleepMs ?? 30_000;
    this.jumpToleranceMs = opts.jumpToleranceMs ?? 2_500;
    this.missedToleranceMs = opts.missedToleranceMs ?? 5_000;
    this.lastZone = deps.systemZone();
  }

  on<K extends keyof ClockEvents>(event: K, fn: Listener<K>): () => void {
    this.listeners[event].add(fn);
    return () => this.listeners[event].delete(fn);
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.tick('start');
  }

  stop(): void {
    this.running = false;
    if (this.timer !== null) this.deps.clearTimeout(this.timer);
    this.timer = null;
  }

  /** Call after data changes (countdown created/edited) so the next wake-up is recomputed. */
  poke(): void {
    if (this.running) this.tick('poke');
  }

  /** Call when the computer wakes from sleep or unlocks. */
  handleResume(): void {
    if (!this.running) return;
    this.emit('resync', { reason: 'resume', at: this.deps.now() });
    this.tick('resume');
  }

  private emit<K extends keyof ClockEvents>(event: K, payload: ClockEvents[K]): void {
    for (const fn of this.listeners[event]) {
      try {
        (fn as Listener<K>)(payload);
      } catch (err) {
        this.deps.onError?.(err);
      }
    }
  }

  private onTimer = (): void => {
    this.timer = null;
    if (!this.running) return;
    const drift = this.deps.now() - this.plannedFireAt;
    if (Math.abs(drift) > this.jumpToleranceMs) this.emit('resync', { reason: 'time-jump', at: this.deps.now() });
    this.tick('timer');
  };

  private evaluating = false;
  private rerun = false;

  private tick(_why: string): void {
    if (this.timer !== null) this.deps.clearTimeout(this.timer);
    this.timer = null;
    // A data change announced while we are mid-evaluation (e.g. a source
    // finishing handling a deadline) must not start a nested pass, or events would be reordered.
    // Remember it and run one more pass after the current one finishes.
    if (this.evaluating) {
      this.rerun = true;
      return;
    }
    this.evaluating = true;
    try {
      for (let pass = 0; pass < 5; pass++) {
        this.rerun = false;
        try {
          this.evaluate();
        } catch (err) {
          this.deps.onError?.(err);
        }
        if (!this.rerun) break;
      }
    } finally {
      this.evaluating = false;
    }
    this.schedule();
  }

  private evaluate(): void {
    const now = this.deps.now();

    const zone = this.deps.systemZone();
    if (zone !== this.lastZone) {
      this.lastZone = zone;
      for (const s of this.sources) s.onSystemZoneChanged?.(zone, now);
      this.emit('resync', { reason: 'zone-change', at: now });
    }

    for (const source of this.sources) {
      for (const d of source.listTracked()) {
        if (d.reachedAt !== null) continue;

        if (d.targetTimestamp <= now) {
          if (source.markReached(d.id, now)) {
            const lateMs = now - d.targetTimestamp;
            this.emit('reached', {
              sourceKind: source.kind,
              id: d.id,
              targetTimestamp: d.targetTimestamp,
              observedAt: now,
              lateMs,
              missedWhileAway: lateMs > this.missedToleranceMs,
            });
          }
          continue;
        }

        const due = d.thresholdsMs
          .filter((t) => !d.firedThresholdsMs.includes(t) && d.targetTimestamp - t <= now)
          .sort((a, b) => a - b); // tightest (smallest remaining) first
        if (due.length === 0) continue;
        const newlyFired = due.filter((t) => source.markThresholdFired(d.id, t, now));
        if (newlyFired.length > 0) {
          const [tightest, ...skipped] = newlyFired;
          this.emit('threshold', {
            sourceKind: source.kind,
            id: d.id,
            thresholdMs: tightest,
            remainingMs: d.targetTimestamp - now,
            observedAt: now,
            skippedThresholdsMs: skipped,
          });
        }
      }
    }
  }

  private schedule(): void {
    if (!this.running) return;
    const now = this.deps.now();
    let next = now + this.maxSleepMs;
    for (const source of this.sources) {
      for (const d of source.listTracked()) {
        if (d.reachedAt !== null) continue;
        if (d.targetTimestamp > now) next = Math.min(next, d.targetTimestamp);
        for (const t of d.thresholdsMs) {
          const at = d.targetTimestamp - t;
          if (at > now && !d.firedThresholdsMs.includes(t)) next = Math.min(next, at);
        }
      }
    }
    const delay = Math.max(1, next - now);
    this.plannedFireAt = now + delay;
    this.timer = this.deps.setTimeout(this.onTimer, delay);
  }
}
