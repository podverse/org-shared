import { breakpoints as defaultBreakpoints } from '@podverse/org-tokens';
import type { Breakpoints } from '@podverse/org-tokens';

/**
 * Same keys as the shipped scale, with numeric values. A caller can pass another scale; the
 * shipped breakpoints stay the default.
 */
type BreakpointScale = {
  [Key in keyof Breakpoints]: number;
};

/**
 * Pure column count for tablet and phone rows. Kept free of React Native so node Vitest can
 * cover it.
 */
export function resolveColumns(
  width: number,
  breakpoints: BreakpointScale = defaultBreakpoints,
): number {
  if (width >= breakpoints.lg) {
    return 3;
  }
  if (width >= breakpoints.md) {
    return 2;
  }
  return 1;
}

export function resolveIsTablet(
  width: number,
  breakpoints: BreakpointScale = defaultBreakpoints,
): boolean {
  return width >= breakpoints.md;
}
