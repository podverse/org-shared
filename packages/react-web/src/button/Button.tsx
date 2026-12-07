import type { ButtonHTMLAttributes, ReactNode } from 'react';

import { joinClassNames } from '../joinClassNames.js';

import styles from './Button.module.css';

export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'link';

export type ButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> & {
  variant: ButtonVariant;
  loading?: boolean;
  children: ReactNode;
};

export function Button({
  variant,
  loading = false,
  disabled = false,
  type = 'button',
  className,
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      {...rest}
      type={type}
      className={joinClassNames(
        styles.button,
        styles[variant],
        loading ? styles.loading : undefined,
        className,
      )}
      disabled={disabled || loading}
      aria-busy={loading ? true : undefined}
    >
      <span className={styles.label}>{children}</span>
    </button>
  );
}
