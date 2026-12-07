import type { ThemeTokens } from '@podverse/org-tokens';

export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'link';

export type ButtonFace = {
  backgroundColor: string;
  borderRadius: number;
  borderWidth: number;
  labelColor: string;
  paddingHorizontal: number;
  paddingVertical: number;
};

export function buttonStyle(tokens: ThemeTokens, variant: ButtonVariant): ButtonFace {
  const padding = {
    borderRadius: tokens.radii.round,
    paddingHorizontal: tokens.spacing.lg,
    paddingVertical: tokens.spacing.md,
  };

  switch (variant) {
    case 'primary':
      return {
        ...padding,
        backgroundColor: tokens.button.primaryBg,
        borderWidth: 0,
        labelColor: tokens.button.primaryColor,
      };
    case 'secondary':
      return {
        ...padding,
        backgroundColor: tokens.button.secondaryBg,
        borderWidth: 0,
        labelColor: tokens.button.secondaryColor,
      };
    case 'danger':
      return {
        ...padding,
        backgroundColor: tokens.button.dangerBg,
        borderWidth: 0,
        labelColor: tokens.button.dangerColor,
      };
    case 'link':
      return {
        ...padding,
        backgroundColor: 'transparent',
        borderWidth: 0,
        labelColor: tokens.text.accent,
      };
  }
}
