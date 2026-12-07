import { createContext, useCallback, useEffect, useMemo, useState } from 'react';
import type { PropsWithChildren } from 'react';

import { getThemeTokens } from '@podverse/org-tokens';
import type { ThemeTokens, UITheme } from '@podverse/org-tokens';

import { createStyles } from './createStyles.js';
import type { MobileThemeStyles } from './createStyles.js';
import { isLightUiTheme } from './lightUiThemes.js';

type MobileStatusBarStyle = 'dark' | 'light';

type ThemeContextValue = {
  setUITheme: (theme: UITheme) => void;
  statusBarStyle: MobileStatusBarStyle;
  styles: MobileThemeStyles;
  tokens: ThemeTokens;
  uiTheme: UITheme;
};

export const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

const DEFAULT_UI_THEME: UITheme = 'dark';

const getStatusBarStyle = (theme: UITheme): MobileStatusBarStyle => {
  if (isLightUiTheme(theme)) {
    return 'dark';
  }

  return 'light';
};

export type ThemeProviderProps = PropsWithChildren<{
  extendStyles?: (theme: UITheme, styles: MobileThemeStyles) => MobileThemeStyles;
  readTheme: () => Promise<UITheme | null>;
  writeTheme: (theme: UITheme) => Promise<void>;
}>;

export function ThemeProvider({
  children,
  extendStyles,
  readTheme,
  writeTheme,
}: ThemeProviderProps) {
  const [uiTheme, setUIThemeState] = useState<UITheme>(DEFAULT_UI_THEME);

  const setUITheme = useCallback(
    (theme: UITheme) => {
      setUIThemeState(theme);
      void writeTheme(theme);
    },
    [writeTheme],
  );

  useEffect(() => {
    let isMounted = true;

    // Unset `uit` stays on dark. The OS color scheme does not pick a theme.
    void (async () => {
      const storedTheme = await readTheme();
      if (!isMounted || storedTheme === null) {
        return;
      }

      setUIThemeState(storedTheme);
    })();

    return () => {
      isMounted = false;
    };
  }, [readTheme]);

  const value = useMemo<ThemeContextValue>(() => {
    const baseStyles = createStyles(uiTheme);
    return {
      setUITheme,
      statusBarStyle: getStatusBarStyle(uiTheme),
      styles: extendStyles === undefined ? baseStyles : extendStyles(uiTheme, baseStyles),
      tokens: getThemeTokens(uiTheme),
      uiTheme,
    };
  }, [extendStyles, setUITheme, uiTheme]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}
