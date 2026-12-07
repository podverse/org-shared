import { useMemo } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import type { GestureResponderEvent } from 'react-native';

import { typography } from '../typography.js';
import { useTheme } from '../useTheme.js';
import { buttonStyle } from './buttonStyle.js';
import type { ButtonVariant } from './buttonStyle.js';

export type { ButtonVariant } from './buttonStyle.js';

/** Same dim as the web button while it is disabled or pressed. */
const DIMMED_OPACITY = 0.6;

export type ButtonProps = {
  accessibilityLabel?: string;
  disabled?: boolean;
  fullWidth?: boolean;
  label: string;
  loading?: boolean;
  onPress: (event: GestureResponderEvent) => void;
  testID?: string;
  variant: ButtonVariant;
};

export function Button({
  accessibilityLabel,
  disabled = false,
  fullWidth = false,
  label,
  loading = false,
  onPress,
  testID,
  variant,
}: ButtonProps) {
  const theme = useTheme();
  const blocked = disabled || loading;
  const accessibleName =
    accessibilityLabel !== undefined && accessibilityLabel !== '' ? accessibilityLabel : label;
  const styles = useMemo(() => {
    const face = buttonStyle(theme.tokens, variant);
    return StyleSheet.create({
      button: {
        alignItems: 'center',
        alignSelf: fullWidth ? 'stretch' : 'flex-start',
        backgroundColor: face.backgroundColor,
        borderRadius: face.borderRadius,
        borderWidth: face.borderWidth,
        justifyContent: 'center',
        overflow: 'hidden',
        paddingHorizontal: face.paddingHorizontal,
        paddingVertical: face.paddingVertical,
      },
      dimmed: {
        opacity: DIMMED_OPACITY,
      },
      indicator: {
        alignItems: 'center',
        bottom: 0,
        justifyContent: 'center',
        left: 0,
        position: 'absolute',
        right: 0,
        top: 0,
      },
      label: {
        color: face.labelColor,
        fontSize: typography.label.fontSize,
        fontWeight: typography.label.fontWeight,
        lineHeight: typography.label.lineHeight,
      },
      labelHidden: {
        opacity: 0,
      },
    });
  }, [fullWidth, theme.tokens, variant]);

  return (
    <Pressable
      accessibilityLabel={accessibleName}
      accessibilityRole="button"
      accessibilityState={{ busy: loading, disabled: blocked }}
      disabled={blocked}
      onPress={onPress}
      style={({ pressed }) => [styles.button, blocked || pressed ? styles.dimmed : null]}
      testID={testID}
    >
      <Text accessible={false} style={[styles.label, loading ? styles.labelHidden : null]}>
        {label}
      </Text>
      {loading ? (
        <View
          accessibilityElementsHidden
          accessible={false}
          importantForAccessibility="no-hide-descendants"
          pointerEvents="none"
          style={styles.indicator}
        >
          <ActivityIndicator color={styles.label.color} size="small" />
        </View>
      ) : null}
    </Pressable>
  );
}
