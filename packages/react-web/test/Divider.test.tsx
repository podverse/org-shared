import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { Divider } from '../src/divider/Divider.js';
import styles from '../src/divider/Divider.module.css';

describe('Divider', () => {
  it('is a separator and includes the spacing class only when withSpacing is set', () => {
    const spacingClass = styles.withSpacing;
    if (spacingClass === undefined || spacingClass === '') {
      throw new Error('Expected a withSpacing class.');
    }

    const { rerender } = render(<Divider />);
    const rule = screen.getByRole('separator');
    expect(rule.tagName).toBe('HR');
    expect(rule.getAttribute('role')).toBe('separator');
    expect(rule.classList.contains(spacingClass)).toBe(false);

    rerender(<Divider withSpacing />);
    expect(screen.getByRole('separator').classList.contains(spacingClass)).toBe(true);
  });
});
