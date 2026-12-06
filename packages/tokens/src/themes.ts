import { radii, spacing } from './scale.js';
import type { Radii, Spacing } from './scale.js';
import { isSemanticName } from './semantic.js';
import type { SemanticName, SemanticTokens } from './semantic.js';
import { dark } from './themes/dark.js';
import { dawn } from './themes/dawn.js';
import { dracula } from './themes/dracula.js';
import { ember } from './themes/ember.js';
import { graphite } from './themes/graphite.js';
import { graphiteLight } from './themes/graphite-light.js';
import { light } from './themes/light.js';
import { violet } from './themes/violet.js';

export const ALL_THEME_IDS = [
  'dark',
  'light',
  'dracula',
  'violet',
  'ember',
  'dawn',
  'graphite',
  'graphite-light',
] as const;

export type ThemeId = (typeof ALL_THEME_IDS)[number];

/** Alias of `ThemeId` for callers that import `UITheme`. */
export type UITheme = ThemeId;

/** Alias of `ALL_THEME_IDS`. */
export const ALL_POSSIBLE_THEMES = ALL_THEME_IDS;

export const DEFAULT_THEME_ID: ThemeId = 'dark';

export const themes: Record<ThemeId, SemanticTokens> = {
  dark,
  light,
  dracula,
  violet,
  ember,
  dawn,
  graphite,
  'graphite-light': graphiteLight,
};

const VAR_REFERENCE = /^var\(--([a-z0-9-]+)\)$/;

function resolveValue(tokens: SemanticTokens, name: string, seen: Set<string>): string {
  if (!isSemanticName(name)) {
    throw new Error(`Unknown semantic token ${name}`);
  }
  if (seen.has(name)) {
    throw new Error(`Cycle at ${name}`);
  }
  const value = tokens[name];
  if (value === undefined) {
    throw new Error(`Missing semantic token ${name}`);
  }
  const match = VAR_REFERENCE.exec(value);
  if (match === null) {
    return value;
  }
  const next = match[1];
  if (next === undefined) {
    throw new Error(`Unreadable reference in ${name}`);
  }
  seen.add(name);
  return resolveValue(tokens, next, seen);
}

function color(tokens: SemanticTokens, name: SemanticName): string {
  return resolveValue(tokens, name, new Set<string>());
}

export type ThemeTokens = {
  background: {
    primary: string;
    secondary: string;
    tertiary: string;
    quaternary: string;
    special: string;
    glow: string;
    opaque: string;
    contrast: string;
    error: string;
    success: string;
    warning: string;
  };
  text: {
    primary: string;
    secondary: string;
    tertiary: string;
    accent: string;
    link: string;
    linkHover: string;
    contrast: string;
    highlighted: string;
    danger: string;
    success: string;
    warning: string;
  };
  border: {
    primary: string;
    secondary: string;
    tertiary: string;
    warning: string;
    error: string;
    opaque: string;
  };
  button: {
    primaryBg: string;
    primaryColor: string;
    primaryBgHover: string;
    secondaryBg: string;
    secondaryColor: string;
    secondaryBgHover: string;
    successBg: string;
    successColor: string;
    successBgHover: string;
    warningBg: string;
    warningColor: string;
    warningBgHover: string;
    highlightBg: string;
    highlightBgHover: string;
    dangerBg: string;
    dangerColor: string;
    dangerBgHover: string;
    outlineColor: string;
    opaqueBg: string;
    opaqueWarningBg: string;
    opaqueWarningColor: string;
    opaqueDangerBg: string;
    opaqueDangerBorder: string;
    enabledIconColor: string;
  };
  spacing: Spacing;
  radii: Radii;
};

export function getThemeTokens(theme: ThemeId): ThemeTokens {
  const tokens = themes[theme];
  if (tokens === undefined) {
    throw new Error(`Missing theme ${theme}`);
  }
  return {
    background: {
      primary: color(tokens, 'background-color-primary'),
      secondary: color(tokens, 'background-color-secondary'),
      tertiary: color(tokens, 'background-color-tertiary'),
      quaternary: color(tokens, 'background-color-quaternary'),
      special: color(tokens, 'background-color-special'),
      glow: color(tokens, 'background-color-glow'),
      opaque: color(tokens, 'background-color-opaque'),
      contrast: color(tokens, 'background-color-contrast'),
      error: color(tokens, 'background-color-error'),
      success: color(tokens, 'background-color-success'),
      warning: color(tokens, 'background-color-warning'),
    },
    text: {
      primary: color(tokens, 'text-color-primary'),
      secondary: color(tokens, 'text-color-secondary'),
      tertiary: color(tokens, 'text-color-tertiary'),
      accent: color(tokens, 'text-color-accent'),
      link: color(tokens, 'text-color-link'),
      linkHover: color(tokens, 'text-color-link-hover'),
      contrast: color(tokens, 'text-color-contrast'),
      highlighted: color(tokens, 'text-color-highlighted'),
      danger: color(tokens, 'text-color-danger'),
      success: color(tokens, 'text-color-success'),
      warning: color(tokens, 'text-color-warning'),
    },
    border: {
      primary: color(tokens, 'border-color-primary'),
      secondary: color(tokens, 'border-color-secondary'),
      tertiary: color(tokens, 'border-color-tertiary'),
      warning: color(tokens, 'border-color-warning'),
      error: color(tokens, 'border-color-error'),
      opaque: color(tokens, 'border-color-opaque'),
    },
    button: {
      primaryBg: color(tokens, 'button-primary-bg'),
      primaryColor: color(tokens, 'button-primary-color'),
      primaryBgHover: color(tokens, 'button-primary-bg-hover'),
      secondaryBg: color(tokens, 'button-secondary-bg'),
      secondaryColor: color(tokens, 'button-secondary-color'),
      secondaryBgHover: color(tokens, 'button-secondary-bg-hover'),
      successBg: color(tokens, 'button-success-bg'),
      successColor: color(tokens, 'button-success-color'),
      successBgHover: color(tokens, 'button-success-bg-hover'),
      warningBg: color(tokens, 'button-warning-bg'),
      warningColor: color(tokens, 'button-warning-color'),
      warningBgHover: color(tokens, 'button-warning-bg-hover'),
      highlightBg: color(tokens, 'button-highlight-bg'),
      highlightBgHover: color(tokens, 'button-highlight-bg-hover'),
      dangerBg: color(tokens, 'button-danger-bg'),
      dangerColor: color(tokens, 'button-danger-color'),
      dangerBgHover: color(tokens, 'button-danger-bg-hover'),
      outlineColor: color(tokens, 'button-outline-color'),
      opaqueBg: color(tokens, 'button-opaque-bg'),
      opaqueWarningBg: color(tokens, 'button-opaque-warning-bg'),
      opaqueWarningColor: color(tokens, 'button-opaque-warning-color'),
      opaqueDangerBg: color(tokens, 'button-opaque-danger-bg'),
      opaqueDangerBorder: color(tokens, 'button-opaque-danger-border'),
      enabledIconColor: color(tokens, 'button-enabled-icon-color'),
    },
    spacing,
    radii,
  };
}
