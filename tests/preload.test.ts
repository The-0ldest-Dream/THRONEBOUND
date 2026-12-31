import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { CH } from '../src/core/api';

describe('preload bridge', () => {
  it('uses exactly the channel names defined in core/api.ts (the preload cannot import them)', () => {
    const src = fs.readFileSync('src/preload/index.ts', 'utf8');
    const block = /const CH = \{([\s\S]*?)\} as const;/.exec(src)![1];
    const preload = Object.fromEntries([...block.matchAll(/(\w+): '([^']+)'/g)].map((m) => [m[1], m[2]]));
    expect(preload).toEqual(CH);
  });
  it('does not import runtime code other than electron (sandboxed preload cannot)', () => {
    const src = fs.readFileSync('src/preload/index.ts', 'utf8');
    const runtimeImports = [...src.matchAll(/^import (?!type)[^;]*from '([^']+)'/gm)].map((m) => m[1]);
    expect(runtimeImports).toEqual(['electron']);
  });
});
