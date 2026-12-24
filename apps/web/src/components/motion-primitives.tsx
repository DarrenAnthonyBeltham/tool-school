'use client';

import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
  type ReactNode
} from 'react';

type RevealCallback = () => void;

const revealCallbacks = new WeakMap<Element, RevealCallback>();
let sharedRevealObserver: IntersectionObserver | null = null;

function getSharedRevealObserver(): IntersectionObserver | null {
  if (typeof window === 'undefined' || typeof IntersectionObserver === 'undefined') {
    return null;
  }
  if (!sharedRevealObserver) {
    sharedRevealObserver = new IntersectionObserver(
      (entries, observer) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const cb = revealCallbacks.get(entry.target);
            if (cb) {
              revealCallbacks.delete(entry.target);
              cb();
            }
            observer.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.12, rootMargin: '0px 0px -36px 0px' }
    );
  }
  return sharedRevealObserver;
}

export function MotionReveal({
  children,
  className = '',
  delayMs = 0,
  direction = 'up'
}: {
  children: ReactNode;
  className?: string;
  delayMs?: number;
  direction?: 'up' | 'down' | 'left' | 'right' | 'scale';
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node) {
      return;
    }

    if (
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      setVisible(true);
      return;
    }

    const observer = getSharedRevealObserver();
    if (!observer) {
      setVisible(true);
      return;
    }

    revealCallbacks.set(node, () => setVisible(true));
    observer.observe(node);
    return () => {
      revealCallbacks.delete(node);
      observer.unobserve(node);
    };
  }, []);

  const hiddenTransform: Record<typeof direction, string> = {
    up: 'translate3d(0, 22px, 0)',
    down: 'translate3d(0, -22px, 0)',
    left: 'translate3d(24px, 0, 0)',
    right: 'translate3d(-24px, 0, 0)',
    scale: 'scale(0.96)'
  };

  return (
    <div
      ref={ref}
      style={{
        opacity: visible ? 1 : 0,
        transform: visible ? 'translate3d(0, 0, 0) scale(1)' : hiddenTransform[direction],
        transitionProperty: 'opacity, transform',
        transitionDuration: '680ms',
        transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)',
        transitionDelay: `${delayMs}ms`
      }}
      className={className}
    >
      {children}
    </div>
  );
}

const SPOTLIGHT_TINTS: Record<
  'indigo' | 'emerald' | 'amber' | 'violet' | 'sky',
  { light: string; dark: string }
> = {
  indigo: {
    light: 'rgba(99, 102, 241, 0.11)',
    dark: 'rgba(129, 140, 248, 0.18)'
  },
  emerald: {
    light: 'rgba(16, 185, 129, 0.12)',
    dark: 'rgba(52, 211, 153, 0.18)'
  },
  amber: {
    light: 'rgba(245, 158, 11, 0.12)',
    dark: 'rgba(251, 191, 36, 0.16)'
  },
  violet: {
    light: 'rgba(139, 92, 246, 0.12)',
    dark: 'rgba(167, 139, 250, 0.18)'
  },
  sky: {
    light: 'rgba(14, 165, 233, 0.12)',
    dark: 'rgba(56, 189, 248, 0.18)'
  }
};

export function SpotlightCard({
  children,
  className = '',
  tint = 'indigo'
}: {
  children: ReactNode;
  className?: string;
  tint?: 'indigo' | 'emerald' | 'amber' | 'violet' | 'sky';
}) {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const rectRef = useRef<DOMRect | null>(null);
  const rafRef = useRef<number | null>(null);
  const hoverCapableRef = useRef<boolean | null>(null);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

  function isHoverCapable(): boolean {
    if (hoverCapableRef.current === null && typeof window !== 'undefined') {
      hoverCapableRef.current = window.matchMedia(
        '(hover: hover) and (pointer: fine)'
      ).matches;
    }
    return Boolean(hoverCapableRef.current);
  }

  function handleMouseEnter() {
    if (!isHoverCapable() || !cardRef.current) {
      return;
    }
    rectRef.current = cardRef.current.getBoundingClientRect();
  }

  function handleMouseMove(event: MouseEvent<HTMLDivElement>) {
    if (!isHoverCapable() || !cardRef.current) {
      return;
    }
    const rect = rectRef.current ?? cardRef.current.getBoundingClientRect();
    rectRef.current = rect;
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;

    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
    }
    rafRef.current = window.requestAnimationFrame(() => {
      rafRef.current = null;
      if (cardRef.current) {
        cardRef.current.style.setProperty('--spot-x', `${x}px`);
        cardRef.current.style.setProperty('--spot-y', `${y}px`);
      }
    });
  }

  function handleMouseLeave() {
    rectRef.current = null;
  }

  const palette = SPOTLIGHT_TINTS[tint];

  return (
    <div
      ref={cardRef}
      onMouseEnter={handleMouseEnter}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      style={
        {
          '--spot-color': palette.light,
          '--spot-color-dark': palette.dark
        } as CSSProperties
      }
      className={`spotlight-card ${className}`}
    >
      {children}
    </div>
  );
}

export function AmbientAurora({
  variant = 'hero'
}: {
  variant?: 'hero' | 'compact' | 'emerald';
}) {
  if (variant === 'emerald') {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden"
      >
        <div className="animate-aurora absolute -left-24 -top-24 h-72 w-72 rounded-full bg-emerald-400/20 blur-2xl md:blur-3xl dark:bg-emerald-500/20" />
        <div className="animate-aurora-reverse absolute -bottom-24 right-0 hidden h-72 w-72 rounded-full bg-teal-400/18 blur-3xl md:block dark:bg-teal-500/18" />
      </div>
    );
  }

  if (variant === 'compact') {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden"
      >
        <div className="animate-aurora absolute -left-20 -top-28 h-72 w-72 rounded-full bg-indigo-500/15 blur-2xl md:blur-3xl dark:bg-indigo-500/22" />
        <div className="animate-aurora-reverse absolute -top-20 right-10 hidden h-64 w-64 rounded-full bg-violet-500/12 blur-3xl md:block dark:bg-violet-500/18" />
      </div>
    );
  }

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden"
    >
      <div className="animate-aurora absolute -left-32 -top-28 h-80 w-80 rounded-full bg-indigo-500/20 blur-2xl md:h-96 md:w-96 md:blur-3xl dark:bg-indigo-500/25" />
      <div className="animate-aurora-reverse absolute right-[-6rem] top-8 hidden h-96 w-96 rounded-full bg-violet-500/16 blur-3xl md:block dark:bg-violet-500/22" />
      <div className="animate-aurora absolute bottom-[-8rem] left-1/3 hidden h-80 w-80 rounded-full bg-emerald-400/14 blur-3xl md:block dark:bg-emerald-500/16" />
    </div>
  );
}

const MARQUEE_ITEMS = [
  'PostgreSQL 16 + pgvector HNSW',
  '100% Course-Isolated RAG',
  '48h Human Creator Lab Review',
  'Verifiable PDF Credentials',
  'BullMQ Async Vector Indexing',
  'Structured Auto-Quiz Engine',
  'Personal Markdown Study Notes',
  'HMAC-Verified Payments',
  '90% Net Creator Share'
] as const;

export function KineticMarquee() {
  return (
    <div className="relative overflow-hidden border-b border-zinc-200/80 bg-white/70 py-3.5 backdrop-blur-xs dark:border-zinc-800/80 dark:bg-zinc-950/70">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 left-0 z-10 w-16 bg-gradient-to-r from-[#fafafa] to-transparent sm:w-28 dark:from-[#09090b]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 right-0 z-10 w-16 bg-gradient-to-l from-[#fafafa] to-transparent sm:w-28 dark:from-[#09090b]"
      />

      <div className="animate-marquee flex w-max items-center gap-8">
        {[...MARQUEE_ITEMS, ...MARQUEE_ITEMS].map((label, idx) => (
          <div
            key={`${label}-${idx}`}
            className="flex shrink-0 items-center gap-2.5 font-mono text-xs font-medium text-zinc-600 dark:text-zinc-400"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-indigo-500/80 dark:bg-indigo-400/80" />
            <span>{label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
