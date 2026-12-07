import type { Meta, StoryObj } from '@storybook/react-vite';

import { Button } from './Button.js';
import type { ButtonVariant } from './Button.js';

const variants: ButtonVariant[] = ['primary', 'secondary', 'danger', 'link'];

const meta = {
  component: Button,
} satisfies Meta<typeof Button>;

export default meta;

type Story = StoryObj<typeof meta>;

function label(variant: ButtonVariant): string {
  if (variant === 'primary') {
    return 'Primary';
  }
  if (variant === 'secondary') {
    return 'Secondary';
  }
  if (variant === 'danger') {
    return 'Danger';
  }
  return 'Link';
}

export const Variants: Story = {
  args: {
    variant: 'primary',
    children: 'Primary',
  },
  render: () => (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--spacing-lg)' }}>
      {variants.map((variant) => (
        <div
          key={variant}
          style={{ display: 'flex', gap: 'var(--spacing-md)', alignItems: 'center' }}
        >
          <Button variant={variant}>{label(variant)}</Button>
          <Button variant={variant} loading>
            {label(variant)}
          </Button>
        </div>
      ))}
    </div>
  ),
};
