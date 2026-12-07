import type { HTMLAttributes } from 'react';

import { joinClassNames } from '../joinClassNames.js';

import styles from './Divider.module.css';

export type DividerProps = Omit<HTMLAttributes<HTMLHRElement>, 'role'> & {
  withSpacing?: boolean;
};

export function Divider({ className, withSpacing = false, ...rest }: DividerProps) {
  return (
    <hr
      {...rest}
      className={joinClassNames(
        styles.divider,
        withSpacing ? styles.withSpacing : undefined,
        className,
      )}
      role="separator"
    />
  );
}
