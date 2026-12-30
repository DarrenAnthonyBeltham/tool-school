'use client';

import * as TabsPrimitive from '@radix-ui/react-tabs';
import type { ComponentPropsWithoutRef } from 'react';
import { cn } from '../lib/cn';

export const Tabs = TabsPrimitive.Root;

export function TabsList({
  className,
  ...props
}: ComponentPropsWithoutRef<typeof TabsPrimitive.List>) {
  return (
    <TabsPrimitive.List
      className={cn(
        'inline-flex h-9 items-center rounded-lg border border-black/10 bg-[#f2efe9] p-1 text-[#6f6a63] dark:border-white/10 dark:bg-[#101113] dark:text-[#848078]',
        className
      )}
      {...props}
    />
  );
}

export function TabsTrigger({
  className,
  ...props
}: ComponentPropsWithoutRef<typeof TabsPrimitive.Trigger>) {
  return (
    <TabsPrimitive.Trigger
      className={cn(
        'inline-flex cursor-pointer items-center justify-center rounded-md px-3 py-1 text-xs font-medium transition-[color,background-color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1d4ed8]/60 dark:focus-visible:ring-[#60a5fa]/60 data-[state=active]:bg-[#fdfcf9] data-[state=active]:text-[#1a1917] data-[state=active]:shadow-[0_1px_2px_rgba(26,25,23,0.06)] dark:data-[state=active]:bg-[#24262b] dark:data-[state=active]:text-[#eceae4] dark:data-[state=active]:shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]',
        className
      )}
      {...props}
    />
  );
}

export function TabsContent({
  className,
  ...props
}: ComponentPropsWithoutRef<typeof TabsPrimitive.Content>) {
  return <TabsPrimitive.Content className={cn('mt-3 focus-visible:outline-none', className)} {...props} />;
}
