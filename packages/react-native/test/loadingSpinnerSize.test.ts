import { describe, expect, it } from 'vitest';

import { loadingSpinnerSize } from '../src/loading-spinner/loadingSpinnerSize.js';
import { typography } from '../src/typography.js';

describe('loadingSpinnerSize', () => {
  it('uses the small indicator for inline and sm, and large from md through xl', () => {
    expect(loadingSpinnerSize('inline').nativeSize).toBe('small');
    expect(loadingSpinnerSize('sm').nativeSize).toBe('small');
    expect(loadingSpinnerSize('md').nativeSize).toBe('large');
    expect(loadingSpinnerSize('lg').nativeSize).toBe('large');
    expect(loadingSpinnerSize('xl').nativeSize).toBe('large');
  });

  it('grows the diameter from sm through xl, with inline at the label line height', () => {
    expect(loadingSpinnerSize('inline').diameter).toBe(typography.label.lineHeight);
    const sm = loadingSpinnerSize('sm').diameter;
    const md = loadingSpinnerSize('md').diameter;
    const lg = loadingSpinnerSize('lg').diameter;
    const xl = loadingSpinnerSize('xl').diameter;
    expect(sm).toBe(16);
    expect(md).toBe(24);
    expect(lg).toBe(32);
    expect(xl).toBe(48);
    expect(sm).toBeLessThan(md);
    expect(md).toBeLessThan(lg);
    expect(lg).toBeLessThan(xl);
    expect(loadingSpinnerSize('sm').scale).toBe(16 / 20);
    expect(loadingSpinnerSize('md').scale).toBe(24 / 36);
  });
});
