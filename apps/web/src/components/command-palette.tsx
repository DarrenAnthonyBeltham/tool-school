'use client';

import {
  ArrowRight,
  Award,
  BookOpen,
  Compass,
  CreditCard,
  GraduationCap,
  Layers,
  Loader2,
  Moon,
  Search,
  Sun,
  User,
  Wrench
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useTheme } from 'next-themes';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getPublicApiUrl } from '@/lib/api-client';
import type { CatalogCourseItem, CatalogResponse } from '@/lib/api-types';
import { formatIdr } from '@/lib/format';

const OPEN_EVENT = 'tool-school:open-command-palette';

interface QuickCommand {
  id: string;
  label: string;
  hint: string;
  section: 'Navigation' | 'Actions';
  href?: string;
  action?: () => void;
  icon: typeof Compass;
}

export function CommandPaletteTrigger() {
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new CustomEvent(OPEN_EVENT))}
      aria-label="Search playbooks (Ctrl+K)"
      className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-black/12 bg-[#fdfcf9] px-2.5 text-xs text-[#6f6a63] transition-[color,background-color,border-color] duration-150 hover:border-black/22 hover:text-[#1a1917] dark:border-white/12 dark:bg-[#1b1d20] dark:text-[#848078] dark:hover:border-white/22 dark:hover:text-[#eceae4]"
    >
      <Search className="h-4 w-4 shrink-0" strokeWidth={1.5} />
      <span className="hidden md:inline">Search</span>
      <kbd className="hidden rounded border border-black/10 bg-[#f2efe9] px-1.5 py-0.5 font-mono text-xs text-[#6f6a63] sm:inline dark:border-white/10 dark:bg-[#101113] dark:text-[#848078]">
        Ctrl K
      </kbd>
    </button>
  );
}

export function CommandPalette() {
  const router = useRouter();
  const { resolvedTheme, setTheme } = useTheme();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [courses, setCourses] = useState<CatalogCourseItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const previouslyFocusedRef = useRef<HTMLElement | null>(null);

  const closePalette = useCallback(() => {
    setOpen(false);
    setQuery('');
    setSelectedIndex(0);
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setOpen((prev) => !prev);
      } else if (event.key === 'Escape' && open) {
        event.preventDefault();
        closePalette();
      }
    };
    const onCustomOpen = () => setOpen(true);

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener(OPEN_EVENT, onCustomOpen);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener(OPEN_EVENT, onCustomOpen);
    };
  }, [closePalette, open]);

  useEffect(() => {
    if (!open) {
      return;
    }
    previouslyFocusedRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 20);
    return () => {
      window.clearTimeout(timer);
      const previous = previouslyFocusedRef.current;
      previouslyFocusedRef.current = null;
      if (previous && document.contains(previous)) {
        previous.focus();
      }
    };
  }, [open]);

  useEffect(() => {
    if (!open) {
      return;
    }

    const controller = new AbortController();
    const trimmed = query.trim();

    const debounceTimer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const params = new URLSearchParams({ limit: '6' });
        if (trimmed) {
          params.set('q', trimmed);
        }
        const response = await fetch(
          `${getPublicApiUrl()}/api/courses?${params.toString()}`,
          { signal: controller.signal }
        );
        if (!response.ok) {
          setCourses([]);
          return;
        }
        const data = (await response.json()) as CatalogResponse;
        setCourses(data.items ?? []);
      } catch (error) {
        if ((error as { name?: string })?.name !== 'AbortError') {
          setCourses([]);
        }
      } finally {
        setLoading(false);
      }
    }, trimmed ? 180 : 0);

    return () => {
      window.clearTimeout(debounceTimer);
      controller.abort();
    };
  }, [open, query]);

  const staticCommands = useMemo<QuickCommand[]>(() => {
    const nextTheme = resolvedTheme === 'dark' ? 'light' : 'dark';
    return [
      {
        id: 'nav-courses',
        label: 'Playbook catalog',
        hint: 'Browse engineering tracks',
        section: 'Navigation',
        href: '/courses',
        icon: Compass
      },
      {
        id: 'nav-learn',
        label: 'My learning',
        hint: 'Resume chapters, bookmarks, and labs',
        section: 'Navigation',
        href: '/learn',
        icon: GraduationCap
      },
      {
        id: 'nav-showcase',
        label: 'Student lab showcase',
        hint: 'Creator-reviewed hands-on builds',
        section: 'Navigation',
        href: '/showcase',
        icon: Award
      },
      {
        id: 'nav-pricing',
        label: 'Plans and pricing',
        hint: 'Starter, Builder Pro, and Staff Max',
        section: 'Navigation',
        href: '/pricing',
        icon: Layers
      },
      {
        id: 'nav-studio',
        label: 'Creator studio',
        hint: 'Author playbooks, labs, and reviews',
        section: 'Navigation',
        href: '/studio',
        icon: Wrench
      },
      {
        id: 'nav-billing',
        label: 'Billing and invoices',
        hint: 'Orders, receipts, and plan changes',
        section: 'Navigation',
        href: '/billing',
        icon: CreditCard
      },
      {
        id: 'nav-account',
        label: 'Account settings',
        hint: 'Profile, notifications, and sessions',
        section: 'Navigation',
        href: '/account',
        icon: User
      },
      {
        id: 'action-theme',
        label: `Switch to ${nextTheme === 'dark' ? 'dark' : 'light'} theme`,
        hint: 'Toggle interface appearance',
        section: 'Actions',
        action: () => setTheme(nextTheme),
        icon: nextTheme === 'dark' ? Moon : Sun
      }
    ];
  }, [resolvedTheme, setTheme]);

  const filteredStatic = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) {
      return staticCommands;
    }
    return staticCommands.filter(
      (cmd) =>
        cmd.label.toLowerCase().includes(trimmed) ||
        cmd.hint.toLowerCase().includes(trimmed)
    );
  }, [query, staticCommands]);

  const selectableItems = useMemo(() => {
    const courseEntries = courses.map((course) => ({
      id: `course-${course.id}`,
      type: 'course' as const,
      course
    }));
    const cmdEntries = filteredStatic.map((command) => ({
      id: command.id,
      type: 'command' as const,
      command
    }));
    return [...courseEntries, ...cmdEntries];
  }, [courses, filteredStatic]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query, courses.length]);

  const runSelected = useCallback(
    (index: number) => {
      const target = selectableItems[index];
      if (!target) {
        return;
      }
      closePalette();
      if (target.type === 'course') {
        router.push(`/courses/${target.course.slug}`);
      } else if (target.command.href) {
        router.push(target.command.href);
      } else if (target.command.action) {
        target.command.action();
      }
    },
    [closePalette, router, selectableItems]
  );

  if (!open) {
    return null;
  }

  const activeOption = selectableItems[selectedIndex];
  const activeOptionId = activeOption
    ? `command-palette-option-${activeOption.id}`
    : undefined;

  function handleDialogKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'Tab') {
      return;
    }
    const panel = panelRef.current;
    if (!panel) {
      return;
    }
    const focusable = Array.from(
      panel.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]):not([tabindex="-1"]), input:not([disabled]), [tabindex]:not([tabindex="-1"])'
      )
    ).filter((element) => element.offsetParent !== null);
    if (focusable.length === 0) {
      return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (!first || !last) {
      return;
    }
    const active = document.activeElement;
    if (event.shiftKey) {
      if (active === first || !panel.contains(active)) {
        event.preventDefault();
        last.focus();
      }
    } else if (active === last) {
      event.preventDefault();
      first.focus();
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Search playbooks and navigation"
      className="fixed inset-0 z-50 flex items-start justify-center bg-[#101113]/55 px-4 pt-[12vh] backdrop-blur-xs"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          closePalette();
        }
      }}
      onKeyDown={handleDialogKeyDown}
    >
      <div
        ref={panelRef}
        className="animate-hero-enter motion-reduce:animate-none w-full max-w-xl overflow-hidden rounded-2xl border border-black/12 bg-[#fdfcf9] shadow-[0_12px_32px_rgba(26,25,23,0.16)] dark:border-white/12 dark:bg-[#1b1d20] dark:shadow-[0_16px_40px_rgba(0,0,0,0.5)]"
      >
        <div className="flex items-center gap-3 border-b border-black/10 px-4 py-3 dark:border-white/10">
          <Search className="h-4 w-4 shrink-0 text-[#6f6a63] dark:text-[#848078]" strokeWidth={1.5} />
          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-expanded="true"
            aria-controls="command-palette-listbox"
            aria-autocomplete="list"
            aria-activedescendant={activeOptionId}
            aria-label="Search playbooks or pages"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'ArrowDown') {
                event.preventDefault();
                setSelectedIndex((prev) =>
                  selectableItems.length === 0 ? 0 : (prev + 1) % selectableItems.length
                );
              } else if (event.key === 'ArrowUp') {
                event.preventDefault();
                setSelectedIndex((prev) =>
                  selectableItems.length === 0
                    ? 0
                    : (prev - 1 + selectableItems.length) % selectableItems.length
                );
              } else if (event.key === 'Enter') {
                event.preventDefault();
                runSelected(selectedIndex);
              }
            }}
            placeholder="Search playbooks or pages"
            className="w-full bg-transparent text-sm text-[#1a1917] placeholder:text-[#6f6a63] focus:outline-none dark:text-[#eceae4] dark:placeholder:text-[#848078]"
          />
          {loading && (
            <Loader2
              className="motion-reduce:animate-none h-4 w-4 shrink-0 animate-spin text-[#6f6a63]"
              strokeWidth={1.5}
              aria-hidden="true"
            />
          )}
          <kbd className="rounded border border-black/10 bg-[#f2efe9] px-1.5 py-0.5 font-mono text-xs text-[#6f6a63] dark:border-white/10 dark:bg-[#101113] dark:text-[#848078]">
            Esc
          </kbd>
        </div>

        <div
          id="command-palette-listbox"
          role="listbox"
          aria-label="Search results"
          className="max-h-[60vh] overflow-y-auto p-2"
        >
          {courses.length > 0 && (
            <div className="mb-2">
              <p className="px-2.5 py-1.5 text-xs font-medium text-[#6f6a63] dark:text-[#848078]">
                Playbooks
              </p>
              <div className="space-y-0.5">
                {courses.map((course, idx) => {
                  const active = idx === selectedIndex;
                  return (
                    <button
                      key={course.id}
                      id={`command-palette-option-course-${course.id}`}
                      role="option"
                      aria-selected={active}
                      tabIndex={-1}
                      type="button"
                      onMouseEnter={() => setSelectedIndex(idx)}
                      onClick={() => runSelected(idx)}
                      className={`flex w-full cursor-pointer items-center justify-between gap-3 rounded-lg px-3 py-2 text-left transition-colors ${
                        active
                          ? 'bg-[#efeae0] text-[#1a1917] dark:bg-[#24262b] dark:text-[#eceae4]'
                          : 'text-[#57534e] hover:bg-[#f2efe9] dark:text-[#a4a096] dark:hover:bg-[#24262b]/60'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <BookOpen className="h-4 w-4 shrink-0 text-[#6f6a63] dark:text-[#848078]" strokeWidth={1.5} />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-[#1a1917] dark:text-[#eceae4]">
                            {course.title}
                          </p>
                          <p className="truncate text-xs text-[#6f6a63] tabular-nums dark:text-[#848078]">
                            {course.category}
                            {typeof course.chapterCount === 'number'
                              ? ` · ${course.chapterCount} chapters`
                              : ''}
                          </p>
                        </div>
                      </div>
                      <span className="shrink-0 font-mono text-xs font-medium text-[#57534e] tabular-nums dark:text-[#a4a096]">
                        {course.priceIdr <= 0 ? 'Free' : formatIdr(course.priceIdr)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {filteredStatic.length > 0 && (
            <div>
              <p className="px-2.5 py-1.5 text-xs font-medium text-[#6f6a63] dark:text-[#848078]">
                Navigation and actions
              </p>
              <div className="space-y-0.5">
                {filteredStatic.map((command, offset) => {
                  const absoluteIdx = courses.length + offset;
                  const active = absoluteIdx === selectedIndex;
                  const Icon = command.icon;
                  return (
                    <button
                      key={command.id}
                      id={`command-palette-option-${command.id}`}
                      role="option"
                      aria-selected={active}
                      tabIndex={-1}
                      type="button"
                      onMouseEnter={() => setSelectedIndex(absoluteIdx)}
                      onClick={() => runSelected(absoluteIdx)}
                      className={`flex w-full cursor-pointer items-center justify-between gap-3 rounded-lg px-3 py-2 text-left transition-colors ${
                        active
                          ? 'bg-[#efeae0] text-[#1a1917] dark:bg-[#24262b] dark:text-[#eceae4]'
                          : 'text-[#57534e] hover:bg-[#f2efe9] dark:text-[#a4a096] dark:hover:bg-[#24262b]/60'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <Icon className="h-4 w-4 shrink-0 text-[#6f6a63] dark:text-[#848078]" strokeWidth={1.5} />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-[#1a1917] dark:text-[#eceae4]">
                            {command.label}
                          </p>
                          <p className="truncate text-xs text-[#6f6a63] dark:text-[#848078]">
                            {command.hint}
                          </p>
                        </div>
                      </div>
                      <ArrowRight
                        className={`h-4 w-4 shrink-0 text-[#6f6a63] transition-opacity dark:text-[#848078] ${
                          active ? 'opacity-100' : 'opacity-0'
                        }`}
                        strokeWidth={1.5}
                      />
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {selectableItems.length === 0 && !loading && (
            <div className="px-4 py-8 text-center text-sm text-[#6f6a63] dark:text-[#848078]">
              No playbooks or pages match &ldquo;{query}&rdquo;
            </div>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-black/10 bg-[#f2efe9] px-4 py-2 font-mono text-xs text-[#6f6a63] dark:border-white/10 dark:bg-[#101113] dark:text-[#848078]">
          <span>Up/Down Navigate · Enter Select</span>
          <span>Esc Close</span>
        </div>
      </div>
    </div>
  );
}
