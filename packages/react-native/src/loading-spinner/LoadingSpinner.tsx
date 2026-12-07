import { useMemo } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { useTheme } from '../useTheme.js';
import { loadingSpinnerColor, loadingSpinnerSize } from './loadingSpinnerSize.js';
import type { LoadingSpinnerSize, LoadingSpinnerVariant } from './loadingSpinnerSize.js';

export type { LoadingSpinnerSize, LoadingSpinnerVariant } from './loadingSpinnerSize.js';

export type LoadingSpinnerProps = {
  accessibilityLabel?: string;
  size?: LoadingSpinnerSize;
  testID?: string;
  variant?: LoadingSpinnerVariant;
};

export function LoadingSpinner({
  accessibilityLabel,
  size = 'md',
  testID,
  variant = 'default',
}: LoadingSpinnerProps) {
  const theme = useTheme();
  const labeled = accessibilityLabel !== undefined && accessibilityLabel !== '';
  const { nativeSize, styles } = useMemo(() => {
    const metrics = loadingSpinnerSize(size);
    return {
      nativeSize: metrics.nativeSize,
      styles: StyleSheet.create({
        frame: {
          alignItems: 'center',
          height: metrics.diameter,
          justifyContent: 'center',
          overflow: 'hidden',
          width: metrics.diameter,
        },
        indicator: {
          height: metrics.box,
          left: (metrics.diameter - metrics.box) / 2,
          position: 'absolute',
          top: (metrics.diameter - metrics.box) / 2,
          transform: [{ scale: metrics.scale }],
          width: metrics.box,
        },
      }),
    };
  }, [size]);
  const color = loadingSpinnerColor(theme.tokens, variant);

  return (
    <View
      accessibilityElementsHidden={labeled ? undefined : true}
      accessibilityLabel={labeled ? accessibilityLabel : undefined}
      accessibilityLiveRegion={labeled ? 'polite' : undefined}
      accessibilityRole={labeled ? 'progressbar' : undefined}
      accessibilityState={labeled ? { busy: true } : undefined}
      accessible={labeled}
      collapsable={false}
      importantForAccessibility={labeled ? 'yes' : 'no'}
      style={styles.frame}
      testID={testID}
    >
      <ActivityIndicator
        accessible={false}
        color={color}
        importantForAccessibility="no"
        size={nativeSize}
        style={styles.indicator}
      />
    </View>
  );
}
