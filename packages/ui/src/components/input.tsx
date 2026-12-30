import type { InputHTMLAttributes } from 'react';
import { cn } from '../lib/cn';

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        'flex h-9 w-full rounded-lg border border-black/12 bg-[#fdfcf9] px-3 py-1 text-sm text-[#1a1917] placeholder:text-[#6f6a63] transition-[color,background-color,border-color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:border-black/22 focus-visible:border-[#1d4ed8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1d4ed8]/25 disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/12 dark:bg-[#101113] dark:text-[#eceae4] dark:placeholder:text-[#848078] dark:hover:border-white/22 dark:focus-visible:border-[#60a5fa] dark:focus-visible:ring-[#60a5fa]/25',
        className
      )}
      {...props}
    />
  );
}
