import { describe, expect, it } from 'vitest';

import { getThemeTokens } from '@podverse/org-tokens';
import type { UITheme } from '@podverse/org-tokens';

import { buttonStyle } from '../src/button/buttonStyle.js';
import type { ButtonVariant } from '../src/button/buttonStyle.js';

const filled: readonly Exclude<ButtonVariant, 'link'>[] = ['primary', 'secondary', 'danger'];

describe('buttonStyle', () => {
  it.each(['dark', 'light'] as const satisfies readonly UITheme[])(
    'returns each variant fill and label color for %s',
    (theme) => {
      const tokens = getThemeTokens(theme);
      expect(buttonStyle(tokens, 'primary')).toMatchObject({
        backgroundColor: tokens.button.primaryBg,
        labelColor: tokens.button.primaryColor,
      });
      expect(buttonStyle(tokens, 'secondary')).toMatchObject({
        backgroundColor: tokens.button.secondaryBg,
        labelColor: tokens.button.secondaryColor,
      });
      expect(buttonStyle(tokens, 'danger')).toMatchObject({
        backgroundColor: tokens.button.dangerBg,
        labelColor: tokens.button.dangerColor,
      });
      expect(buttonStyle(tokens, 'link')).toMatchObject({
        backgroundColor: 'transparent',
        labelColor: tokens.text.accent,
      });
      for (const variant of filled) {
        expect(buttonStyle(tokens, variant).backgroundColor).not.toBe('transparent');
      }
    },
  );
});
