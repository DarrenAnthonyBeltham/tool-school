import { cva, type VariantProps } from 'class-variance-authority';
import type { HTMLAttributes } from 'react';
import { cn } from '../lib/cn';

const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-xs font-normal tracking-normal tabular-nums',
  {
    variants: {
      variant: {
        neutral:
          'border-black/10 bg-[#f2efe9] text-[#57534e] dark:border-white/10 dark:bg-[#24262b] dark:text-[#a4a096]',
        accent:
          'border-[#1d4ed8]/20 bg-[#1d4ed8]/[0.07] text-[#1d4ed8] dark:border-[#60a5fa]/25 dark:bg-[#60a5fa]/12 dark:text-[#93c5fd]',
        success:
          'border-[#15803d]/20 bg-[#eef7f0] text-[#15803d] dark:border-[#4ade80]/25 dark:bg-[#4ade80]/10 dark:text-[#86efac]',
        warning:
          'border-[#b45309]/25 bg-[#fef8eb] text-[#92400e] dark:border-[#f59e0b]/25 dark:bg-[#f59e0b]/10 dark:text-[#fcd34d]',
        danger:
          'border-[#b91c1c]/25 bg-[#fef2f2] text-[#b91c1c] dark:border-[#f87171]/25 dark:bg-[#f87171]/10 dark:text-[#fca5a5]'
      }
    },
    defaultVariants: {
      variant: 'neutral'
    }
  }
);

export interface BadgeProps
  extends HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant, className }))} {...props} />;
}
