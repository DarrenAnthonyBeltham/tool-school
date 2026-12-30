import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import type { ButtonHTMLAttributes } from 'react';
import { cn } from '../lib/cn';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg text-sm font-medium transition-[color,background-color,border-color,transform] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1d4ed8]/60 focus-visible:ring-offset-2 focus-visible:ring-offset-[#f8f6f1] dark:focus-visible:ring-[#60a5fa]/60 dark:focus-visible:ring-offset-[#151618] active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50 cursor-pointer',
  {
    variants: {
      variant: {
        primary:
          'bg-[#1d4ed8] text-white shadow-[0_1px_2px_rgba(26,25,23,0.08)] hover:bg-[#1e40af] dark:bg-[#eceae4] dark:text-[#151618] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] dark:hover:bg-white',
        secondary:
          'bg-[#efeae0] text-[#1a1917] hover:bg-[#e5dfd3] dark:bg-[#24262b] dark:text-[#eceae4] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] dark:hover:bg-[#2d3036]',
        outline:
          'border border-black/12 bg-[#fdfcf9] text-[#1a1917] shadow-[0_1px_2px_rgba(26,25,23,0.04)] hover:border-black/22 hover:bg-[#f2efe9] dark:border-white/12 dark:bg-[#1b1d20] dark:text-[#eceae4] dark:shadow-none dark:hover:border-white/22 dark:hover:bg-[#24262b]',
        ghost:
          'text-[#57534e] hover:bg-[#efeae0]/80 hover:text-[#1a1917] dark:text-[#a4a096] dark:hover:bg-[#24262b] dark:hover:text-[#eceae4]',
        destructive:
          'bg-[#b91c1c] text-white hover:bg-[#991b1b] dark:bg-[#dc2626] dark:hover:bg-[#b91c1c]'
      },
      size: {
        sm: 'h-8 px-3 text-xs',
        md: 'h-9 px-4 text-sm',
        lg: 'h-11 px-5 text-sm',
        icon: 'h-9 w-9'
      }
    },
    defaultVariants: {
      variant: 'primary',
      size: 'md'
    }
  }
);

export interface ButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export function Button({
  className,
  variant,
  size,
  asChild = false,
  ...props
}: ButtonProps) {
  const Component = asChild ? Slot : 'button';
  return (
    <Component className={cn(buttonVariants({ variant, size, className }))} {...props} />
  );
}
