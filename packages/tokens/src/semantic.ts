export const SEMANTIC_NAMES = [
  'background-color-primary',
  'background-color-secondary',
  'background-color-tertiary',
  'background-color-quaternary',
  'background-color-special',
  'background-color-opaque',
  'background-color-glow',
  'background-color-contrast',
  'background-color-error',
  'background-color-success',
  'background-color-warning',
  'border-color-primary',
  'border-color-secondary',
  'border-color-tertiary',
  'border-color-warning',
  'border-color-error',
  'border-color-opaque',
  'box-shadow-focus',
  'tab-focus-ring-color',
  'text-color-primary',
  'text-color-secondary',
  'text-color-tertiary',
  'text-color-accent',
  'text-color-link',
  'text-color-link-hover',
  'text-color-contrast',
  'text-color-highlighted',
  'text-color-danger',
  'text-color-success',
  'text-color-warning',
  'text-line-height',
  'progress-bar-before',
  'progress-bar-after',
  'progress-bar-highlighted',
  'progress-chapter-marker',
  'table-row-selected-bg',
  'background-gradient-primary',
  'button-primary-bg',
  'button-primary-color',
  'button-primary-bg-hover',
  'button-secondary-bg',
  'button-secondary-color',
  'button-secondary-bg-hover',
  'button-success-bg',
  'button-success-color',
  'button-success-bg-hover',
  'button-warning-bg',
  'button-warning-color',
  'button-warning-bg-hover',
  'button-highlight-bg',
  'button-highlight-bg-hover',
  'button-danger-bg',
  'button-danger-color',
  'button-danger-bg-hover',
  'button-outline-color',
  'button-opaque-bg',
  'button-opaque-warning-bg',
  'button-opaque-warning-color',
  'button-opaque-danger-bg',
  'button-opaque-danger-border',
  'button-enabled-icon-color',
] as const;

export type SemanticName = (typeof SEMANTIC_NAMES)[number];

export type SemanticTokens = Record<SemanticName, string>;

export function isSemanticName(name: string): name is SemanticName {
  for (const semanticName of SEMANTIC_NAMES) {
    if (semanticName === name) {
      return true;
    }
  }
  return false;
}
