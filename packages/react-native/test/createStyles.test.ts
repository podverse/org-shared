import { describe, expect, it } from 'vitest';

import { extendTheme, getThemeTokens } from '@podverse/org-tokens';

import { createStyles } from '../src/createStyles.js';

describe('createStyles', () => {
  it('uses background.primary for the dark screen and background.secondary for the pane sheet', () => {
    const tokens = getThemeTokens('dark');
    expect(createStyles('dark').screen.backgroundColor).toBe(tokens.background.primary);
    expect(createStyles('dark').paneSheet.backgroundColor).toBe(tokens.background.secondary);
  });

  it('keeps that mapping on light', () => {
    const tokens = getThemeTokens('light');
    expect(createStyles('light').screen.backgroundColor).toBe(tokens.background.primary);
    expect(createStyles('light').paneSheet.backgroundColor).toBe(tokens.background.secondary);
  });

  it('lets extendTheme replace the screen background on the returned styles', () => {
    const tokens = getThemeTokens('dark');
    const styles = createStyles('dark');
    const extended = extendTheme(styles, {
      screen: { backgroundColor: tokens.background.secondary },
    });
    expect(extended.screen.backgroundColor).toBe(tokens.background.secondary);
    expect(extended.paneSheet.backgroundColor).toBe(styles.paneSheet.backgroundColor);
    expect(styles.screen.backgroundColor).toBe(tokens.background.primary);
  });
});
