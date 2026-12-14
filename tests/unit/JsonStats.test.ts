import { describe, expect, it } from 'vitest';
import { computeJsonStats, countLines } from '../../src/services/JsonStats';

describe('computeJsonStats', () => {
  it('counts nested objects, arrays, properties and items', () => {
    const value = { users: [{ id: 1, name: 'John' }, { id: 2, name: 'Jane' }], meta: { tags: ['a', 'b', 'c'] } };
    expect(computeJsonStats(value)).toEqual({ objects: 4, arrays: 2, properties: 7, items: 5 });
  });

  it('handles scalars and empty containers', () => {
    expect(computeJsonStats(42)).toEqual({ objects: 0, arrays: 0, properties: 0, items: 0 });
    expect(computeJsonStats({ a: [], b: {} })).toEqual({ objects: 2, arrays: 1, properties: 2, items: 0 });
  });

  it('survives very deep nesting', () => {
    let deep: unknown = 1;
    for (let i = 0; i < 100_000; i++) deep = [deep];
    expect(computeJsonStats(deep).arrays).toBe(100_000);
  });
});

describe('countLines', () => {
  it('counts lines like an editor', () => {
    expect(countLines('')).toBe(1);
    expect(countLines('{}')).toBe(1);
    expect(countLines('{\n}\n')).toBe(3);
  });
});
