import type { Meta, StoryObj } from '@storybook/react-vite';

import { LoadingSpinner } from './LoadingSpinner.js';
import type { LoadingSpinnerSize } from './LoadingSpinner.js';

const sizes: LoadingSpinnerSize[] = ['inline', 'sm', 'md', 'lg', 'xl'];

const meta = {
  component: LoadingSpinner,
} satisfies Meta<typeof LoadingSpinner>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Sizes: Story = {
  render: () => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--spacing-lg)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--spacing-lg)' }}>
        {sizes.map((size) =>
          size === 'inline' ? (
            <span key={size} style={{ fontSize: 'var(--font-size-lg)' }}>
              <LoadingSpinner size={size} ariaLabel="Loading" />
            </span>
          ) : (
            <LoadingSpinner key={size} size={size} ariaLabel="Loading" />
          ),
        )}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--spacing-lg)' }}>
        {sizes.map((size) => (
          <LoadingSpinner key={size} size={size} variant="primary" ariaLabel="Loading" />
        ))}
      </div>
    </div>
  ),
};
