import { describe, expect, it } from 'vitest';
import { stepPlayerNavHistory } from '../usePlayerNavHistory';

describe('stepPlayerNavHistory', () => {
  it('tracks push, pop back/forward, replace, and branch truncation accurately', () => {
    let state = { entries: ['k0'], index: 0 };

    // Push two views
    state = stepPlayerNavHistory(state, { key: 'k1', navType: 'PUSH' });
    expect(state).toEqual({ entries: ['k0', 'k1'], index: 1 });

    state = stepPlayerNavHistory(state, { key: 'k2', navType: 'PUSH' });
    expect(state).toEqual({ entries: ['k0', 'k1', 'k2'], index: 2 });

    // REPLACE swaps current key without extending history
    state = stepPlayerNavHistory(state, { key: 'k2b', navType: 'REPLACE' });
    expect(state).toEqual({ entries: ['k0', 'k1', 'k2b'], index: 2 });

    // POP back to k1 then k0
    state = stepPlayerNavHistory(state, { key: 'k1', navType: 'POP' });
    expect(state).toEqual({ entries: ['k0', 'k1', 'k2b'], index: 1 });

    state = stepPlayerNavHistory(state, { key: 'k0', navType: 'POP' });
    expect(state).toEqual({ entries: ['k0', 'k1', 'k2b'], index: 0 });

    // POP forward to k1
    state = stepPlayerNavHistory(state, { key: 'k1', navType: 'POP' });
    expect(state).toEqual({ entries: ['k0', 'k1', 'k2b'], index: 1 });

    // New PUSH truncates forward stack (k2b dropped)
    state = stepPlayerNavHistory(state, { key: 'k3', navType: 'PUSH' });
    expect(state).toEqual({ entries: ['k0', 'k1', 'k3'], index: 2 });

    // Duplicate key is a no-op
    expect(stepPlayerNavHistory(state, { key: 'k3', navType: 'PUSH' })).toBe(state);

    // Unknown POP resets safely to index 0
    state = stepPlayerNavHistory(state, { key: 'unknown', navType: 'POP' });
    expect(state).toEqual({ entries: ['unknown'], index: 0 });
  });
});
