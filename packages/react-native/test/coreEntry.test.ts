import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const packageRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const srcDir = join(packageRoot, 'src');

const localImportPattern = /from '(\.[^']+)'/g;

function sourcePath(specifier: string, fromDir: string): string {
  const base = join(fromDir, specifier).replace(/\.js$/, '');
  return `${base}.ts`;
}

function valueImportsReactNative(source: string): boolean {
  const withoutTypeImports = source
    .split('\n')
    .filter((line) => !line.trimStart().startsWith('import type '))
    .join('\n');
  return /from 'react-native'/.test(withoutTypeImports) || /from 'react(?:\/[^']*)?'/.test(withoutTypeImports);
}

function moduleGraph(entry: string): string[] {
  const seen = new Set<string>();
  const pending = [entry];
  while (pending.length > 0) {
    const current = pending.pop();
    if (current === undefined || seen.has(current)) {
      continue;
    }
    seen.add(current);
    const source = readFileSync(current, 'utf8');
    const fromDir = dirname(current);
    for (const match of source.matchAll(localImportPattern)) {
      const specifier = match[1];
      if (specifier === undefined) {
        continue;
      }
      pending.push(sourcePath(specifier, fromDir));
    }
  }
  return [...seen];
}

describe('core entry', () => {
  it('is exported for Node and does not import React or React Native', () => {
    const manifest = JSON.parse(readFileSync(join(packageRoot, 'package.json'), 'utf8')) as {
      exports: { './core': { default: string; types: string } };
    };
    expect(manifest.exports['./core']).toEqual({
      types: './dist/core.d.ts',
      default: './dist/core.js',
    });

    const files = moduleGraph(join(srcDir, 'core.ts'));
    const offenders = files.filter((file) => valueImportsReactNative(readFileSync(file, 'utf8')));
    expect(offenders).toEqual([]);
  });
});
