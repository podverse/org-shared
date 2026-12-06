type PlainObject = Record<string, unknown>;

export type DeepPartial<T> = {
  [K in keyof T]?: T[K] extends PlainObject ? DeepPartial<T[K]> : T[K];
};

function isPlainObject(value: unknown): value is PlainObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function extendTheme<T extends PlainObject>(base: T, overrides: DeepPartial<T>): T {
  const merged: PlainObject = {};
  const overrideRecord: PlainObject = overrides;
  for (const key of Object.keys(base)) {
    const baseValue = base[key];
    const overrideValue = overrideRecord[key];
    if (isPlainObject(baseValue)) {
      const nestedOverride = isPlainObject(overrideValue) ? overrideValue : {};
      merged[key] = extendTheme(baseValue, nestedOverride);
      continue;
    }
    if (overrideValue !== undefined) {
      merged[key] = overrideValue;
      continue;
    }
    merged[key] = baseValue;
  }
  for (const key of Object.keys(overrideRecord)) {
    if (Object.prototype.hasOwnProperty.call(base, key)) {
      continue;
    }
    const overrideValue = overrideRecord[key];
    if (overrideValue !== undefined) {
      merged[key] = overrideValue;
    }
  }
  // Every key was copied from T or from a partial of T.
  return merged as T;
}
