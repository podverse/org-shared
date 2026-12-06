import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { mergeBySelector, parseCustomPropertyBlocks, readPodverseStyles } from './parsePodverseScss.js';

const packageRoot = path.resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
const podverseStyles = path.resolve(packageRoot, '../../../podverse/packages/ui/src/styles');
const tokensCssPath = path.join(packageRoot, 'dist/css/tokens.css');
const podversePresent =
  existsSync(path.join(podverseStyles, '_themes.scss')) &&
  existsSync(path.join(podverseStyles, '_variables-root.scss'));

const PODVERSE_THEME_IDS = ['dark', 'light', 'dracula', 'violet', 'ember', 'dawn'] as const;

function propertiesFromCss(source: string): {
  scale: Record<string, string>;
  themes: Record<string, Record<string, string>>;
} {
  const merged = mergeBySelector(parseCustomPropertyBlocks(source));
  const scale = merged.get(':root');
  if (scale === undefined) {
    throw new Error('tokens.css has no :root scale block');
  }
  const themes: Record<string, Record<string, string>> = {};
  for (const [selector, properties] of merged) {
    if (selector === ':root') {
      continue;
    }
    const ids = [...selector.matchAll(/data-ui-theme='([^']+)'/g)].map((match) => match[1]);
    if (ids.length !== 1) {
      throw new Error(`Expected one theme id in selector: ${selector}`);
    }
    const id = ids[0];
    if (id === undefined) {
      throw new Error(`Expected one theme id in selector: ${selector}`);
    }
    themes[id] = properties;
  }
  return { scale, themes };
}

describe('css', () => {
  it('snapshots tokens.css', () => {
    expect(existsSync(tokensCssPath), 'Run npm run build -w @podverse/org-tokens first.').toBe(true);
    expect(readFileSync(tokensCssPath, 'utf8')).toMatchSnapshot();
  });

  it('writes one file per theme', () => {
    const darkFile = readFileSync(path.join(packageRoot, 'dist/css/theme-dark.css'), 'utf8');
    expect(darkFile.startsWith(":root,\n[data-ui-theme='dark']")).toBe(true);
    expect(darkFile).toContain('#030626');
    const lightFile = readFileSync(path.join(packageRoot, 'dist/css/theme-light.css'), 'utf8');
    expect(lightFile.startsWith("[data-ui-theme='light']")).toBe(true);
    expect(lightFile).not.toContain(':root');
    const graphiteLight = readFileSync(path.join(packageRoot, 'dist/css/theme-graphite-light.css'), 'utf8');
    expect(graphiteLight).toContain("[data-ui-theme='graphite-light']");
    const scss = readFileSync(path.join(packageRoot, 'dist/scss/_tokens.scss'), 'utf8');
    expect(scss).toContain('$color-text: var(--text-color-primary);');
    expect(scss).toContain('$font-weight-semibold: var(--font-weight-bold);');
  });

  if (!podversePresent) {
    console.info(`Skipping Podverse parity: ${podverseStyles} is missing`);
  }

  it.skipIf(!podversePresent)('matches the six Podverse themes and the :root scale', () => {
    const generated = propertiesFromCss(readFileSync(tokensCssPath, 'utf8'));
    const podverse = readPodverseStyles(podverseStyles);
    expect(generated.scale).toEqual(podverse.scale);
    for (const id of PODVERSE_THEME_IDS) {
      expect(generated.themes[id], id).toEqual(podverse.themes[id]);
    }
  });
});
