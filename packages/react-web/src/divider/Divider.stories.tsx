import type { Meta, StoryObj } from '@storybook/react-vite';

import { Divider } from './Divider.js';

const meta = {
  component: Divider,
} satisfies Meta<typeof Divider>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Spacing: Story = {
  render: () => (
    <div>
      <p>Above</p>
      <Divider />
      <p>Between</p>
      <Divider withSpacing />
      <p>Below</p>
    </div>
  ),
};
