export interface CategoryVisualTheme {
  dotColor: string;
  accentText: string;
  accentBg: string;
  bannerGradient: string;
  iconKey: 'ai' | 'systems' | 'tools' | 'interview';
  tagline: string;
}

const DEFAULT_THEME: CategoryVisualTheme = {
  dotColor: 'bg-[#1d4ed8] dark:bg-[#60a5fa]',
  accentText: 'text-[#1d4ed8] dark:text-[#93c5fd]',
  accentBg: 'bg-[#f2efe9] dark:bg-[#24262b]',
  bannerGradient: 'bg-[#f2efe9]/60 dark:bg-[#101113]/60',
  iconKey: 'systems',
  tagline: 'Production engineering playbooks and labs'
};

const CATEGORY_THEMES: Record<string, CategoryVisualTheme> = {
  'Applied AI Engineering': {
    dotColor: 'bg-[#1d4ed8] dark:bg-[#60a5fa]',
    accentText: 'text-[#1d4ed8] dark:text-[#93c5fd]',
    accentBg: 'bg-[#f2efe9] dark:bg-[#24262b]',
    bannerGradient: 'bg-[#f2efe9]/60 dark:bg-[#101113]/60',
    iconKey: 'ai',
    tagline: 'RAG pipelines, evals, embeddings, and LLM systems'
  },
  'Modern Software Engineering': {
    dotColor: 'bg-[#0369a1] dark:bg-[#38bdf8]',
    accentText: 'text-[#0369a1] dark:text-[#7dd3fc]',
    accentBg: 'bg-[#f2efe9] dark:bg-[#24262b]',
    bannerGradient: 'bg-[#f2efe9]/60 dark:bg-[#101113]/60',
    iconKey: 'systems',
    tagline: 'Distributed backends, APIs, Postgres, and reliability'
  },
  'Developer Tools': {
    dotColor: 'bg-[#15803d] dark:bg-[#4ade80]',
    accentText: 'text-[#15803d] dark:text-[#86efac]',
    accentBg: 'bg-[#f2efe9] dark:bg-[#24262b]',
    bannerGradient: 'bg-[#f2efe9]/60 dark:bg-[#101113]/60',
    iconKey: 'tools',
    tagline: 'CLIs, monorepos, containers, CI, and automation'
  },
  'Technical Interview Prep': {
    dotColor: 'bg-[#b45309] dark:bg-[#f59e0b]',
    accentText: 'text-[#92400e] dark:text-[#fcd34d]',
    accentBg: 'bg-[#f2efe9] dark:bg-[#24262b]',
    bannerGradient: 'bg-[#f2efe9]/60 dark:bg-[#101113]/60',
    iconKey: 'interview',
    tagline: 'System design drills, trade-offs, and architecture'
  }
};

export function getCategoryVisualTheme(category: string): CategoryVisualTheme {
  return CATEGORY_THEMES[category] ?? DEFAULT_THEME;
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    return 'TS';
  }
  if (parts.length === 1) {
    return (parts[0] ?? 'TS').slice(0, 2).toUpperCase();
  }
  return `${parts[0]?.[0] ?? ''}${parts[parts.length - 1]?.[0] ?? ''}`.toUpperCase();
}
