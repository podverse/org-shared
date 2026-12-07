import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { LoadingSpinner } from '../src/loading-spinner/LoadingSpinner.js';

describe('LoadingSpinner', () => {
  it('exposes a status name when ariaLabel is set', () => {
    render(<LoadingSpinner ariaLabel="Loading feed" />);
    const status = screen.getByRole('status');
    expect(status.getAttribute('aria-label')).toBe('Loading feed');
  });

  it('is hidden from assistive tech when ariaLabel is absent', () => {
    const { container } = render(<LoadingSpinner />);
    const spinner = container.querySelector('span');
    if (spinner === null) {
      throw new Error('Expected a spinner element.');
    }
    expect(spinner.getAttribute('aria-hidden')).toBe('true');
    expect(screen.queryByRole('status')).toBeNull();
  });
});
