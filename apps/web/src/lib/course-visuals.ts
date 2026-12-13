export interface CategoryVisualTheme {
  bannerGradient: string;
  accentText: string;
  accentBg: string;
  iconKey: 'ai' | 'systems' | 'tools' | 'interview';
  tagline: string;
}

const DEFAULT_THEME: CategoryVisualTheme = {
  bannerGradient:
    'from-indigo-500/15 via-violet-500/10 to-transparent dark:from-indigo-500/20 dark:via-violet-500/10 dark:to-transparent',
  accentText: 'text-indigo-700 dark:text-indigo-300',
  accentBg: 'bg-indigo-600/10 dark:bg-indigo-500/20',
  iconKey: 'systems',
  tagline: 'Production engineering playbooks & labs'
};

const CATEGORY_THEMES: Record<string, CategoryVisualTheme> = {
  'Applied AI Engineering': {
    bannerGradient:
      'from-violet-500/16 via-indigo-500/10 to-sky-500/5 dark:from-violet-500/22 dark:via-indigo-500/12 dark:to-sky-500/5',
    accentText: 'text-violet-700 dark:text-violet-300',
    accentBg: 'bg-violet-600/10 dark:bg-violet-500/20',
    iconKey: 'ai',
    tagline: 'RAG pipelines, evals, embeddings & LLM systems'
  },
  'Modern Software Engineering': {
    bannerGradient:
      'from-sky-500/16 via-indigo-500/10 to-transparent dark:from-sky-500/22 dark:via-indigo-500/12 dark:to-transparent',
    accentText: 'text-sky-700 dark:text-sky-300',
    accentBg: 'bg-sky-600/10 dark:bg-sky-500/20',
    iconKey: 'systems',
    tagline: 'Distributed backends, APIs, Postgres & reliability'
  },
  'Developer Tools': {
    bannerGradient:
      'from-emerald-500/16 via-teal-500/10 to-transparent dark:from-emerald-500/22 dark:via-teal-500/12 dark:to-transparent',
    accentText: 'text-emerald-700 dark:text-emerald-300',
    accentBg: 'bg-emerald-600/10 dark:bg-emerald-500/20',
    iconKey: 'tools',
    tagline: 'CLIs, monorepos, containers, CI & automation'
  },
  'Technical Interview Prep': {
    bannerGradient:
      'from-amber-500/16 via-orange-500/10 to-transparent dark:from-amber-500/22 dark:via-orange-500/12 dark:to-transparent',
    accentText: 'text-amber-800 dark:text-amber-300',
    accentBg: 'bg-amber-500/15 dark:bg-amber-500/20',
    iconKey: 'interview',
    tagline: 'System design drills, trade-offs & architecture'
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
