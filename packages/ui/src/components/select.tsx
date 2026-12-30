'use client';

import * as SelectPrimitive from '@radix-ui/react-select';
import { Check, ChevronDown, ChevronUp } from 'lucide-react';
import type { ComponentPropsWithoutRef } from 'react';
import { cn } from '../lib/cn';

export const Select = SelectPrimitive.Root;
export const SelectGroup = SelectPrimitive.Group;
export const SelectValue = SelectPrimitive.Value;

export function SelectTrigger({
  className,
  children,
  ...props
}: ComponentPropsWithoutRef<typeof SelectPrimitive.Trigger>) {
  return (
    <SelectPrimitive.Trigger
      className={cn(
        'group flex h-9 w-full cursor-pointer items-center justify-between gap-2 rounded-lg border border-black/12 bg-[#fdfcf9] px-3 text-sm text-[#1a1917] transition-[color,background-color,border-color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:border-black/22 focus-visible:border-[#1d4ed8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1d4ed8]/25 data-[state=open]:border-[#1d4ed8] disabled:cursor-not-allowed disabled:opacity-50 data-[placeholder]:text-[#6f6a63] dark:border-white/12 dark:bg-[#101113] dark:text-[#eceae4] dark:hover:border-white/22 dark:focus-visible:border-[#60a5fa] dark:focus-visible:ring-[#60a5fa]/25 dark:data-[state=open]:border-[#60a5fa] dark:data-[placeholder]:text-[#848078] [&>span]:truncate',
        className
      )}
      {...props}
    >
      {children}
      <SelectPrimitive.Icon asChild>
        <ChevronDown
          className="h-4 w-4 shrink-0 text-[#6f6a63] transition-transform duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] group-data-[state=open]:rotate-180 group-data-[state=open]:text-[#1a1917] dark:text-[#848078] dark:group-data-[state=open]:text-[#eceae4]"
          strokeWidth={1.5}
        />
      </SelectPrimitive.Icon>
    </SelectPrimitive.Trigger>
  );
}

export function SelectContent({
  className,
  children,
  position = 'popper',
  ...props
}: ComponentPropsWithoutRef<typeof SelectPrimitive.Content>) {
  return (
    <SelectPrimitive.Portal>
      <SelectPrimitive.Content
        position={position}
        sideOffset={6}
        className={cn(
          'select-content-animated relative z-[60] max-h-72 min-w-[9rem] overflow-hidden rounded-xl border border-black/12 bg-[#fdfcf9] text-[#1a1917] shadow-[0_8px_24px_rgba(26,25,23,0.10)] dark:border-white/12 dark:bg-[#1b1d20] dark:text-[#eceae4] dark:shadow-[0_12px_32px_rgba(0,0,0,0.45)]',
          position === 'popper' && 'min-w-[var(--radix-select-trigger-width)]',
          className
        )}
        {...props}
      >
        <SelectPrimitive.ScrollUpButton className="flex cursor-default items-center justify-center py-1 text-[#6f6a63]">
          <ChevronUp className="h-4 w-4" strokeWidth={1.5} />
        </SelectPrimitive.ScrollUpButton>
        <SelectPrimitive.Viewport className="p-1">
          {children}
        </SelectPrimitive.Viewport>
        <SelectPrimitive.ScrollDownButton className="flex cursor-default items-center justify-center py-1 text-[#6f6a63]">
          <ChevronDown className="h-4 w-4" strokeWidth={1.5} />
        </SelectPrimitive.ScrollDownButton>
      </SelectPrimitive.Content>
    </SelectPrimitive.Portal>
  );
}

export function SelectItem({
  className,
  children,
  ...props
}: ComponentPropsWithoutRef<typeof SelectPrimitive.Item>) {
  return (
    <SelectPrimitive.Item
      className={cn(
        'relative flex w-full cursor-pointer select-none items-center rounded-lg py-2 pl-8 pr-3 text-sm text-[#57534e] outline-none transition-colors duration-100 focus:bg-[#efeae0] focus:text-[#1a1917] data-[state=checked]:font-medium data-[state=checked]:text-[#1d4ed8] data-[disabled]:pointer-events-none data-[disabled]:opacity-50 dark:text-[#a4a096] dark:focus:bg-[#24262b] dark:focus:text-[#eceae4] dark:data-[state=checked]:text-[#93c5fd]',
        className
      )}
      {...props}
    >
      <span className="absolute left-2.5 flex h-4 w-4 items-center justify-center">
        <SelectPrimitive.ItemIndicator>
          <Check className="h-4 w-4 text-[#1d4ed8] dark:text-[#60a5fa]" strokeWidth={1.5} />
        </SelectPrimitive.ItemIndicator>
      </span>
      <SelectPrimitive.ItemText>{children}</SelectPrimitive.ItemText>
    </SelectPrimitive.Item>
  );
}
