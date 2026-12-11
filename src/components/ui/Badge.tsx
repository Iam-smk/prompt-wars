import React from 'react';
import { cn } from '@/utils/cn';

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: 'default' | 'violet' | 'cyan' | 'success' | 'warning' | 'danger';
}

export function Badge({
  className,
  variant = 'default',
  children,
  ...props
}: BadgeProps) {
  const styles: Record<NonNullable<BadgeProps['variant']>, string> = {
    default: 'bg-slate-800 text-slate-300 border-slate-700',
    violet: 'bg-violet-500/15 text-violet-300 border-violet-500/35',
    cyan: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/35',
    success: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35',
    warning: 'bg-amber-500/15 text-amber-300 border-amber-500/35',
    danger: 'bg-rose-500/15 text-rose-300 border-rose-500/35',
  };

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium tracking-wide',
        styles[variant],
        className
      )}
      {...props}
    >
      {children}
    </span>
  );
}
