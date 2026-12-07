import { getThemeTokens } from '@podverse/org-tokens';
import type { UITheme } from '@podverse/org-tokens';

export type MobileThemeStyles = {
  border: {
    borderColor: string;
  };
  buttonPrimary: {
    backgroundColor: string;
    color: string;
  };
  buttonSecondary: {
    backgroundColor: string;
    color: string;
  };
  buttonDanger: {
    backgroundColor: string;
    color: string;
  };
  buttonSuccess: {
    backgroundColor: string;
    color: string;
  };
  /** Page wash. `background.primary` on every theme. */
  screen: {
    backgroundColor: string;
  };
  /** Raised sheet on the page wash. `background.secondary` on every theme. */
  paneSheet: {
    backgroundColor: string;
  };
  textPrimary: {
    color: string;
  };
  textSecondary: {
    color: string;
  };
  /** Empty-field hint. Leading search and filter marks use this. They are not controls. */
  textPlaceholder: {
    color: string;
  };
};

export const createStyles = (theme: UITheme): MobileThemeStyles => {
  const tokens = getThemeTokens(theme);

  return {
    border: {
      borderColor: tokens.border.tertiary,
    },
    buttonPrimary: {
      backgroundColor: tokens.button.primaryBg,
      color: tokens.button.primaryColor,
    },
    buttonSecondary: {
      backgroundColor: tokens.button.secondaryBg,
      color: tokens.button.secondaryColor,
    },
    buttonDanger: {
      backgroundColor: tokens.button.dangerBg,
      color: tokens.button.dangerColor,
    },
    buttonSuccess: {
      backgroundColor: tokens.button.successBg,
      color: tokens.button.successColor,
    },
    screen: {
      backgroundColor: tokens.background.primary,
    },
    paneSheet: {
      backgroundColor: tokens.background.secondary,
    },
    textPrimary: {
      color: tokens.text.primary,
    },
    textSecondary: {
      color: tokens.text.secondary,
    },
    textPlaceholder: {
      color: tokens.text.secondary,
    },
  };
};
