import type { Preview } from '@storybook/react-vite';

import '@podverse/org-tokens/css/tokens.css';
import './preview.css';

const preview: Preview = {
  parameters: {
    layout: 'padded',
  },
};

export default preview;
