import { describe, expect, it } from 'vitest';

import { getThemeTokens } from '@podverse/org-tokens';

import { dividerStyle } from '../src/divider/dividerStyle.js';

describe('dividerStyle', () => {
  it('uses border.opaque and adds spacing 2xl only when asked', () => {
    const tokens = getThemeTokens('dark');
    expect(dividerStyle(tokens, false)).toEqual({
      borderTopColor: tokens.border.opaque,
      marginBottom: 0,
    });
    expect(dividerStyle(tokens, true)).toEqual({
      borderTopColor: tokens.border.opaque,
      marginBottom: tokens.spacing['2xl'],
    });
  });
});
