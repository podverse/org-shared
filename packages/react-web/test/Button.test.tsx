import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { Button } from '../src/button/Button.js';
import type { ButtonProps } from '../src/button/Button.js';

type VariantRequired = undefined extends ButtonProps['variant'] ? never : true;

describe('Button', () => {
  it('keeps the label, sets aria-busy, and disables while loading', () => {
    render(<Button variant="primary" loading>Save</Button>);
    const button = screen.getByRole('button');
    expect(button.textContent).toBe('Save');
    expect(button.getAttribute('aria-busy')).toBe('true');
    expect(button.hasAttribute('disabled')).toBe(true);
  });

  it('requires variant', () => {
    const required: VariantRequired = true;
    expect(required).toBe(true);
  });
});
