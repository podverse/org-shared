import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { useTheme } from '../useTheme.js';
import { dividerStyle } from './dividerStyle.js';

export type DividerProps = {
  testID?: string;
  withSpacing?: boolean;
};

export function Divider({ testID, withSpacing = false }: DividerProps) {
  const theme = useTheme();
  const styles = useMemo(() => {
    const face = dividerStyle(theme.tokens, withSpacing);
    return StyleSheet.create({
      rule: {
        borderTopColor: face.borderTopColor,
        borderTopWidth: StyleSheet.hairlineWidth,
        marginBottom: face.marginBottom,
        width: '100%',
      },
    });
  }, [theme.tokens, withSpacing]);

  return (
    <View
      accessibilityElementsHidden
      accessible={false}
      importantForAccessibility="no"
      style={styles.rule}
      testID={testID}
    />
  );
}
