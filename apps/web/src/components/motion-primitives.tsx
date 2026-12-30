'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';

interface MotionRevealProps {
  children: ReactNode;
  className?: string;
  delayMs?: number;
}

/**
 * Restrained scroll-triggered reveal (8px rise, 360ms ease-out).
 * Respects prefers-reduced-motion and renders immediately when unsupported.
 */
export function MotionReveal({
  children,
  className = '',
  delayMs = 0
}: MotionRevealProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setVisible(true);
      return;
    }
    const node = ref.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: '0px 0px -40px 0px', threshold: 0.05 }
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const clampedDelay = Math.min(delayMs, 240);

  return (
    <div
      ref={ref}
      style={{
        transitionDelay: visible ? `${clampedDelay}ms` : '0ms',
        transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)'
      }}
      className={`transition-[opacity,transform] duration-300 motion-reduce:transform-none motion-reduce:opacity-100 motion-reduce:transition-none ${
        visible ? 'translate-y-0 opacity-100' : 'translate-y-2 opacity-0'
      } ${className}`}
    >
      {children}
    </div>
  );
}
