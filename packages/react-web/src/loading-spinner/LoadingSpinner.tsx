import { joinClassNames } from '../joinClassNames.js';

import styles from './LoadingSpinner.module.css';

export type LoadingSpinnerSize = 'inline' | 'sm' | 'md' | 'lg' | 'xl';

export type LoadingSpinnerVariant = 'default' | 'primary';

export type LoadingSpinnerProps = {
  size?: LoadingSpinnerSize;
  ariaLabel?: string;
  variant?: LoadingSpinnerVariant;
  className?: string;
};

const sizeClass: Record<LoadingSpinnerSize, string | undefined> = {
  inline: styles.inline,
  sm: styles.sm,
  md: styles.md,
  lg: styles.lg,
  xl: styles.xl,
};

export function LoadingSpinner({
  size = 'md',
  ariaLabel,
  variant = 'default',
  className,
}: LoadingSpinnerProps) {
  const classes = joinClassNames(
    styles.spinner,
    sizeClass[size],
    variant === 'primary' ? styles.primary : undefined,
    className,
  );
  if (ariaLabel !== undefined && ariaLabel !== '') {
    return <span className={classes} role="status" aria-label={ariaLabel} />;
  }
  return <span className={classes} aria-hidden="true" />;
}
