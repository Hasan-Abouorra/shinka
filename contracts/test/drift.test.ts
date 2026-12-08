import { describe, expect, it } from 'vitest';
import { findDrift } from '../src/generate';

describe('Verträge im Repository', () => {
  it('passen zum Code; sonst "pnpm contracts:export" ausführen', () => {
    expect(findDrift()).toEqual([]);
  });
});
