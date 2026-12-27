import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cx } from './cx.js';

export type ButtonVariant = 'default' | 'primary' | 'danger' | 'ghost' | 'play';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  small?: boolean;
  children: ReactNode;
}

export function Button({
  variant = 'default',
  small = false,
  className,
  type = 'button',
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cx('am-btn', `am-btn--${variant}`, small && 'am-btn--small', className)}
      {...rest}
    >
      {children}
    </button>
  );
}
