import type { ChapterIndexStatus, CourseLevel } from '@tool-school/shared';

export function formatIdr(amount: number): string {
  if (amount <= 0) {
    return 'Free';
  }
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0
  }).format(amount);
}

export function formatCourseLevel(level: CourseLevel): string {
  switch (level) {
    case 'BEGINNER':
      return 'Beginner';
    case 'INTERMEDIATE':
      return 'Intermediate';
    case 'ADVANCED':
      return 'Advanced';
  }
}

export function formatDate(iso: string): string {
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  }).format(new Date(iso));
}

export function getIndexStatusVariant(
  status: ChapterIndexStatus
): 'neutral' | 'warning' | 'success' | 'danger' {
  switch (status) {
    case 'READY':
      return 'success';
    case 'INDEXING':
      return 'warning';
    case 'FAILED':
      return 'danger';
    case 'DRAFT':
      return 'neutral';
  }
}