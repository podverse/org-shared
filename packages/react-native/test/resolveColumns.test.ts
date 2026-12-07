import { describe, expect, it } from 'vitest';

import { breakpoints } from '@podverse/org-tokens';

import { resolveColumns, resolveIsTablet } from '../src/resolveColumns.js';

describe('resolveColumns', () => {
  it('returns 1 column below md, 2 from md, and 3 from lg', () => {
    expect(resolveColumns(breakpoints.md - 1)).toBe(1);
    expect(resolveColumns(breakpoints.md)).toBe(2);
    expect(resolveColumns(breakpoints.lg - 1)).toBe(2);
    expect(resolveColumns(breakpoints.lg)).toBe(3);
  });
});

describe('resolveIsTablet', () => {
  it('is true at md', () => {
    expect(resolveIsTablet(breakpoints.md - 1)).toBe(false);
    expect(resolveIsTablet(breakpoints.md)).toBe(true);
  });
});
