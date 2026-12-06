import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { SCALE_NAMES, scale } from '../dist/scale.js';
import { SCSS_ALIASES } from '../dist/scssAliases.js';
import { SEMANTIC_NAMES } from '../dist/semantic.js';
import { ALL_THEME_IDS, themes } from '../dist/themes.js';

const packageRoot = path.resolve(fileURLToPath(new URL('.', import.meta.url)), '..');

function linesFor(names: readonly string[], values: { [key: string]: string }): string[] {
  return names.map((name) => {
    const value = values[name];
    if (value === undefined) {
      throw new Error(`Missing --${name}`);
    }
    return `  --${name}: ${value};`;
  });
}

function block(selector: string, lines: readonly string[]): string {
  return `${selector} {\n${lines.join('\n')}\n}\n`;
}

function themeSelector(id: string): string {
  if (id === 'dark') {
    return ":root,\n[data-ui-theme='dark']";
  }
  return `[data-ui-theme='${id}']`;
}

function themeBlock(id: string): string {
  const values = themes[id];
  if (values === undefined) {
    throw new Error(`Missing theme ${id}`);
  }
  return block(themeSelector(id), linesFor(SEMANTIC_NAMES, values));
}

const tokensCss = [
  block(':root', linesFor(SCALE_NAMES, scale)),
  ...ALL_THEME_IDS.map((id) => themeBlock(id)),
].join('\n');

const cssDir = path.join(packageRoot, 'dist/css');
const scssDir = path.join(packageRoot, 'dist/scss');
await mkdir(cssDir, { recursive: true });
await mkdir(scssDir, { recursive: true });
await writeFile(path.join(cssDir, 'tokens.css'), tokensCss);
for (const id of ALL_THEME_IDS) {
  await writeFile(path.join(cssDir, `theme-${id}.css`), themeBlock(id));
}
await writeFile(path.join(scssDir, '_tokens.scss'), SCSS_ALIASES.endsWith('\n') ? SCSS_ALIASES : `${SCSS_ALIASES}\n`);
