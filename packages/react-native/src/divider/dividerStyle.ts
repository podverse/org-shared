import type { ThemeTokens } from '@podverse/org-tokens';

export type DividerFace = {
  borderTopColor: string;
  marginBottom: number;
};

export function dividerStyle(tokens: ThemeTokens, withSpacing: boolean): DividerFace {
  return {
    borderTopColor: tokens.border.opaque,
    marginBottom: withSpacing ? tokens.spacing['2xl'] : 0,
  };
}
