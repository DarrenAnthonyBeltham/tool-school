export const COURSE_CATEGORIES = [
  { slug: 'applied-ai-engineering', label: 'Applied AI Engineering' },
  { slug: 'backend-distributed-systems', label: 'Backend & Distributed Systems' },
  { slug: 'fullstack-typescript', label: 'Full-Stack TypeScript' },
  { slug: 'databases-vector-search', label: 'Databases & Vector Search' }
] as const;

export const COURSE_LEVELS = [
  { slug: 'beginner', value: 'BEGINNER', label: 'Beginner' },
  { slug: 'intermediate', value: 'INTERMEDIATE', label: 'Intermediate' },
  { slug: 'advanced', value: 'ADVANCED', label: 'Advanced' }
] as const;

export function resolveCategoryFilter(raw?: string): {
  slug: string;
  dbValue: string;
} | null {
  if (!raw) {
    return null;
  }
  const normalized = raw.trim().toLowerCase();
  if (!normalized || normalized === 'all') {
    return null;
  }

  const matched = COURSE_CATEGORIES.find(
    (item) => item.slug === normalized || item.label.toLowerCase() === normalized
  );
  if (matched) {
    return { slug: matched.slug, dbValue: matched.label };
  }

  const fallbackSlug = normalized.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return { slug: fallbackSlug, dbValue: raw.trim() };
}

export function resolveLevelFilter(raw?: string): {
  slug: string;
  dbValue: 'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED';
} | null {
  if (!raw) {
    return null;
  }
  const normalized = raw.trim().toLowerCase();
  if (!normalized || normalized === 'all') {
    return null;
  }

  const matched = COURSE_LEVELS.find(
    (item) => item.slug === normalized || item.value.toLowerCase() === normalized
  );
  return matched ? { slug: matched.slug, dbValue: matched.value } : null;
}

export function buildCleanCoursesHref(params: {
  q?: string;
  category?: string;
  level?: string;
}): string {
  const query = new URLSearchParams();
  const trimmedQuery = params.q?.trim();
  const category = resolveCategoryFilter(params.category);
  const level = resolveLevelFilter(params.level);

  if (trimmedQuery) {
    query.set('q', trimmedQuery);
  }
  if (category) {
    query.set('category', category.slug);
  }
  if (level) {
    query.set('level', level.slug);
  }

  const qs = query.toString();
  return qs ? `/courses?${qs}` : '/courses';
}