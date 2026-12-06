import { readFileSync } from 'node:fs';

export type DeclarationBlock = {
  selector: string;
  properties: Record<string, string>;
};

export function normalizeValue(value: string): string {
  return value.replace(/\s+/g, ' ').replace(/\( /g, '(').replace(/ \)/g, ')').trim();
}

export function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
}

function parseDeclarations(body: string): Record<string, string> {
  const properties: Record<string, string> = {};
  for (const part of body.split(';')) {
    const colon = part.indexOf(':');
    if (colon < 0) {
      continue;
    }
    const name = part.slice(0, colon).trim();
    if (!name.startsWith('--')) {
      continue;
    }
    properties[name.slice(2)] = normalizeValue(part.slice(colon + 1));
  }
  return properties;
}

export function parseCustomPropertyBlocks(source: string): DeclarationBlock[] {
  const text = stripComments(source);
  const blocks: DeclarationBlock[] = [];
  let index = 0;
  while (index < text.length) {
    const open = text.indexOf('{', index);
    if (open < 0) {
      break;
    }
    const selector = normalizeValue(text.slice(index, open));
    let depth = 1;
    let cursor = open + 1;
    while (cursor < text.length && depth > 0) {
      const char = text[cursor];
      if (char === '{') {
        depth += 1;
      } else if (char === '}') {
        depth -= 1;
      }
      cursor += 1;
    }
    const body = text.slice(open + 1, cursor - 1);
    if (selector.startsWith(':root') || selector.includes('data-ui-theme')) {
      blocks.push({ selector, properties: parseDeclarations(body) });
    }
    index = cursor;
  }
  return blocks;
}

export function mergeBySelector(blocks: DeclarationBlock[]): Map<string, Record<string, string>> {
  const merged = new Map<string, Record<string, string>>();
  for (const block of blocks) {
    const existing = merged.get(block.selector);
    if (existing === undefined) {
      merged.set(block.selector, { ...block.properties });
      continue;
    }
    for (const [name, value] of Object.entries(block.properties)) {
      const previous = existing[name];
      if (previous !== undefined && previous !== value) {
        throw new Error(`${block.selector} defines --${name} twice`);
      }
      existing[name] = value;
    }
  }
  return merged;
}

export function readPodverseStyles(stylesDir: string): {
  scale: Record<string, string>;
  themes: Record<string, Record<string, string>>;
} {
  const rootSource = readFileSync(`${stylesDir}/_variables-root.scss`, 'utf8');
  const themeSource = readFileSync(`${stylesDir}/_themes.scss`, 'utf8');
  const rootBlocks = mergeBySelector(parseCustomPropertyBlocks(rootSource));
  const scale = rootBlocks.get(':root');
  if (scale === undefined) {
    throw new Error('Podverse _variables-root.scss has no :root block');
  }
  const themeBlocks = mergeBySelector(parseCustomPropertyBlocks(themeSource));
  const themes: Record<string, Record<string, string>> = {};
  for (const [selector, properties] of themeBlocks) {
    const ids = [...selector.matchAll(/data-ui-theme='([^']+)'/g)].map((match) => match[1]);
    if (ids.length !== 1) {
      throw new Error(`Expected one theme id in selector: ${selector}`);
    }
    const id = ids[0];
    if (id === undefined) {
      throw new Error(`Expected one theme id in selector: ${selector}`);
    }
    const existing = themes[id];
    themes[id] = existing === undefined ? properties : { ...existing, ...properties };
  }
  return { scale, themes };
}
