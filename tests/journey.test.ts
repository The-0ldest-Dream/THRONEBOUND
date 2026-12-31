import { describe, expect, it } from 'vitest';
import { ENCOUNTERS, journeyState } from '../src/core/journey';
import { ok, stack } from './helpers';

describe('journey', () => {
  it('moves only with completed effort, and new tasks never push the character back', () => {
    const s = stack();
    const a = ok(s.tasks.create({ title: 'a', effortWeight: 4 }));
    expect(journeyState(s.tasks.list(), 20).fraction).toBe(0);
    ok(s.tasks.complete(a.id));
    ok(s.tasks.complete(a.id)); // completing again adds nothing
    expect(journeyState(s.tasks.list(), 20).fraction).toBe(0.2);
    for (let i = 0; i < 30; i++) ok(s.tasks.create({ title: `new ${i}` }));
    expect(journeyState(s.tasks.list(), 20).fraction).toBe(0.2);
    ok(s.tasks.archive(a.id));
    expect(journeyState(s.tasks.list(), 20).fraction).toBe(0.2); // archiving keeps the step
    ok(s.tasks.restore(a.id));
    ok(s.tasks.reopen(a.id));
    expect(journeyState(s.tasks.list(), 20).fraction).toBe(0);
  });
  it('reaches the throne, then starts the next road; groups are not double counted', () => {
    const s = stack();
    const group = ok(s.tasks.create({ title: 'group', effortWeight: 9 }));
    const kids = [10, 10].map((w) => ok(s.tasks.create({ title: 'k', parentId: group.id, effortWeight: w })));
    ok(s.tasks.complete(group.id, { withSubtasks: true }));
    let j = journeyState(s.tasks.list(), 20);
    expect([j.earned, j.fraction, j.crowns, j.region.id]).toEqual([20, 1, 0, 'throne']);
    expect(j.checkpoints.map((c) => c.at)).toEqual([0.5, 1]);
    expect(kids).toHaveLength(2);
    ok(s.tasks.complete(ok(s.tasks.create({ title: 'next', effortWeight: 5 })).id));
    j = journeyState(s.tasks.list(), 20);
    expect([j.crowns, j.fraction, j.checkpoints.length]).toEqual([1, 0.25, 1]);
  });
  it('encounters are in order along the road', () => {
    expect([...ENCOUNTERS].sort((a, b) => a.at - b.at)).toEqual([...ENCOUNTERS]);
  });
});
