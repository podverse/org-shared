import { scale } from '@podverse/org-tokens';
import type { ThemeTokens } from '@podverse/org-tokens';

import { typography } from '../typography.js';

const REM_IN_POINTS = 16;
const SMALL_BOX = 20;
const LARGE_BOX = 36;
const SMALL_MAX_POINTS = 20;

export type LoadingSpinnerSize = 'inline' | 'sm' | 'md' | 'lg' | 'xl';

export type LoadingSpinnerVariant = 'default' | 'primary';

export type LoadingSpinnerNativeSize = 'small' | 'large';

export type LoadingSpinnerMetrics = {
  box: number;
  diameter: number;
  nativeSize: LoadingSpinnerNativeSize;
  scale: number;
};

function remToPoints(value: string): number {
  if (!value.endsWith('rem')) {
    throw new Error(`Expected a rem length from the token scale, got ${value}`);
  }
  const magnitude = Number(value.slice(0, -'rem'.length));
  if (!Number.isFinite(magnitude)) {
    throw new Error(`Expected a rem length from the token scale, got ${value}`);
  }
  return magnitude * REM_IN_POINTS;
}

function diameterFor(size: LoadingSpinnerSize): number {
  switch (size) {
    case 'inline':
      return typography.label.lineHeight;
    case 'sm':
      return remToPoints(scale['font-size-base']);
    case 'md':
      return remToPoints(scale['font-size-xl']);
    case 'lg':
      return remToPoints(scale['font-size-2xl']);
    case 'xl':
      return remToPoints(scale['large-item-size']);
  }
}

export function loadingSpinnerSize(size: LoadingSpinnerSize): LoadingSpinnerMetrics {
  const diameter = diameterFor(size);
  const nativeSize = diameter <= SMALL_MAX_POINTS ? 'small' : 'large';
  const box = nativeSize === 'small' ? SMALL_BOX : LARGE_BOX;
  return {
    box,
    diameter,
    nativeSize,
    scale: diameter / box,
  };
}

export function loadingSpinnerColor(tokens: ThemeTokens, variant: LoadingSpinnerVariant): string {
  switch (variant) {
    case 'default':
      return tokens.text.primary;
    case 'primary':
      return tokens.border.primary;
  }
}
