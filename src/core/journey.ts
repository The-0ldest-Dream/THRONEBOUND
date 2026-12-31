/**
 * The road to the throne, derived entirely from completed tasks.
 *
 * The road has a fixed length in effort points, so adding new tasks never
 * moves the character backwards; only completing work moves it forward (and
 * reopening or permanently deleting completed work takes that step back).
 * Nothing is stored: animations cannot change progress.
 */
import { units } from './task-tree';
import type { Task } from './task-types';

export const JOURNEY_LENGTHS = [20, 40, 80, 160] as const;
export const DEFAULT_JOURNEY_LENGTH = 40;

export const REGIONS = [
  { id: 'ruins', name: 'Forgotten Ruins' },
  { id: 'forest', name: 'Dark Forest' },
  { id: 'bridge', name: 'Ancient Bridge' },
  { id: 'battlefield', name: 'Crimson Battlefield' },
  { id: 'fortress', name: 'Abandoned Fortress' },
  { id: 'throne', name: 'Throne Hall' },
] as const;

/** Fixed encounters along the road. Each is cleared by reaching it: there is no combat and no penalty. */
export const ENCOUNTERS = [
  { at: 0.08, foe: 'barrier' },
  { at: 0.16, foe: 'shade' },
  { at: 0.25, foe: 'chest' },
  { at: 0.33, foe: 'thornwall' },
  { at: 0.42, foe: 'gravewing' },
  { at: 0.5, foe: 'chest' },
  { at: 0.58, foe: 'iron-brute' },
  { at: 0.7, foe: 'sealed-gate' },
  { at: 0.8, foe: 'shade' },
  { at: 0.92, foe: 'hollow-king' },
] as const;

export interface JourneyState {
  length: number;
  /** All effort ever completed (that still exists). */
  earned: number;
  /** How many times the throne has been reached. */
  crowns: number;
  /** Effort walked on the current road, and as 0..1. */
  walked: number;
  fraction: number;
  region: (typeof REGIONS)[number];
  /** Completed tasks on the current road, as places to plant flags. */
  checkpoints: Array<{ taskId: string; title: string; at: number }>;
}

export function journeyState(tasks: Task[], length: number = DEFAULT_JOURNEY_LENGTH): JourneyState {
  const done = units(tasks)
    .filter((t) => t.completedAt !== null)
    .sort((a, b) => a.completedAt! - b.completedAt! || a.id.localeCompare(b.id));
  const earned = Math.round(done.reduce((n, t) => n + t.effortWeight, 0) * 100) / 100;
  // Exactly reaching the end counts as standing on the throne, not as the start of the next road.
  const crowns = earned > 0 ? Math.ceil(earned / length) - 1 : 0;
  const walked = earned - crowns * length;
  const fraction = Math.min(1, walked / length);
  const checkpoints: JourneyState['checkpoints'] = [];
  let sum = 0;
  for (const t of done) {
    sum += t.effortWeight;
    const onRoad = sum - crowns * length;
    if (onRoad > 0) checkpoints.push({ taskId: t.id, title: t.title, at: Math.min(1, onRoad / length) });
  }
  const region = REGIONS[Math.min(REGIONS.length - 1, Math.floor(fraction * REGIONS.length))];
  return { length, earned, crowns, walked, fraction, region, checkpoints };
}
