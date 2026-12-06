import { readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { extendTheme } from '../src/extendTheme.js';
import { SEMANTIC_NAMES } from '../src/semantic.js';
import { ALL_THEME_IDS, DEFAULT_THEME_ID, getThemeTokens, themes } from '../src/themes.js';

const themeDir = path.resolve(fileURLToPath(new URL('.', import.meta.url)), '../src/themes');

describe('themes', () => {
  it('gives every theme every semantic name and no extras', () => {
    const expected = [...SEMANTIC_NAMES].sort();
    for (const id of ALL_THEME_IDS) {
      expect(Object.keys(themes[id]).sort()).toEqual(expected);
    }
  });

  it('matches ALL_THEME_IDS to the theme files', () => {
    const files = readdirSync(themeDir)
      .filter((name) => name.endsWith('.ts'))
      .map((name) => name.slice(0, -'.ts'.length))
      .sort();
    expect([...ALL_THEME_IDS].sort()).toEqual(files);
  });

  it('defaults to dark', () => {
    expect(DEFAULT_THEME_ID).toBe('dark');
  });

  it('resolves var() references for the mobile token map', () => {
    const dark = getThemeTokens('dark');
    expect(dark.background.primary).toBe('#030626');
    expect(dark.button.primaryBg).toBe('#3d9dfe');
    expect(dark.button.primaryColor).toBe('#000000');
    expect(dark.button.secondaryBg).toBe('rgba(37, 42, 100, 0.6)');
    expect(dark.button.successColor).toBe('#ffffff');
    expect(dark.spacing).toEqual({
      none: 0,
      xs: 2,
      sm: 4,
      md: 8,
      base: 12,
      lg: 16,
      xl: 20,
      '2xl': 24,
      '3xl': 28,
      '4xl': 32,
    });
    expect(dark.radii).toEqual({ sm: 10, md: 10, artwork: 0, round: 1600 });
    expect(getThemeTokens('light').button.successColor).toBe('#ffffff');
    expect(getThemeTokens('violet').button.warningColor).toBe('#0a0a0f');
    expect(getThemeTokens('dawn').button.warningColor).toBe('#1a1a1a');
    expect(getThemeTokens('ember').button.primaryColor).toBe('#140606');
    expect(getThemeTokens('dracula').button.primaryColor).toBe('#282a36');
    expect(getThemeTokens('graphite').button.primaryBg).toBe('#60a5fa');
    expect(getThemeTokens('graphite').button.successBg).toBe('#15803d');
    expect(getThemeTokens('graphite').text.warning).toBe('#ffb84d');
    expect(getThemeTokens('graphite-light').background.primary).toBe('#ffffff');
    expect(getThemeTokens('graphite-light').button.primaryBg).toBe('#2563eb');
  });
});

describe('extendTheme', () => {
  it('overrides one value and leaves the rest alone', () => {
    const next = extendTheme(themes.dark, { 'text-color-primary': '#123456' });
    expect(next['text-color-primary']).toBe('#123456');
    expect(next['text-color-secondary']).toBe(themes.dark['text-color-secondary']);
    expect(themes.dark['text-color-primary']).toBe('#ffffff');
    expect(next).not.toBe(themes.dark);
  });

  it('merges a nested override without dropping siblings', () => {
    const base = { color: { page: '#111111', card: '#222222' }, space: '1rem' };
    const next = extendTheme(base, { color: { page: '#ffffff' } });
    expect(next).toEqual({ color: { page: '#ffffff', card: '#222222' }, space: '1rem' });
    expect(base.color.page).toBe('#111111');
  });
});
