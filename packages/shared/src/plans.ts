import type {
  AiStudyMode,
  BillingCycle,
  OrderType,
  PlanTier,
  QuizDifficulty
} from './enums';

export interface PlanEntitlements {
  monthlyMessageLimit: number;
  monthlyQuizLimit: number | null;
  unlimitedQuizzes: boolean;
  ragTopK: number;
  rateLimitPerMinute: number;
  chapterSummary: boolean;
  exportStudyNotes: boolean;
  priorityModel: boolean;
  allowedStudyModes: readonly AiStudyMode[];
  allowedQuizDifficulties: readonly QuizDifficulty[];
}

export interface PlanDefinition {
  tier: PlanTier;
  name: string;
  shortName: string;
  badge: string | null;
  highlighted: boolean;
  audience: string;
  tagline: string;
  description: string;
  monthlyPriceIdr: number;
  annualPriceIdr: number;
  annualSavingsPercent: number;
  ctaLabel: string;
  highlights: readonly string[];
  entitlements: PlanEntitlements;
}

export interface PlanComparisonRow {
  feature: string;
  category: 'Tutor & Retrieval' | 'Mastery & Study Tools' | 'Speed & Intelligence';
  values: Record<PlanTier, string>;
}

export interface PlanPriceOverrides {
  proMonthlyPriceIdr?: number;
  maxMonthlyPriceIdr?: number;
  annualDiscountPercent?: number;
  freeMonthlyMessageLimit?: number;
  proMonthlyMessageLimit?: number;
  maxMonthlyMessageLimit?: number;
  freeMonthlyQuizLimit?: number;
}

const DEFAULT_PRO_MONTHLY_PRICE_IDR = 149000;
const DEFAULT_MAX_MONTHLY_PRICE_IDR = 349000;
const DEFAULT_ANNUAL_DISCOUNT_PERCENT = 20;

export function calculateAnnualPriceIdr(
  monthlyPriceIdr: number,
  discountPercent = DEFAULT_ANNUAL_DISCOUNT_PERCENT
): number {
  if (monthlyPriceIdr <= 0) {
    return 0;
  }
  const rawAnnual = monthlyPriceIdr * 12 * ((100 - discountPercent) / 100);
  return Math.round(rawAnnual / 1000) * 1000;
}

export function buildPlanCatalog(overrides: PlanPriceOverrides = {}): PlanDefinition[] {
  const proMonthly = overrides.proMonthlyPriceIdr ?? DEFAULT_PRO_MONTHLY_PRICE_IDR;
  const maxMonthly = overrides.maxMonthlyPriceIdr ?? DEFAULT_MAX_MONTHLY_PRICE_IDR;
  const discountPercent =
    overrides.annualDiscountPercent ?? DEFAULT_ANNUAL_DISCOUNT_PERCENT;
  const freeMessages = overrides.freeMonthlyMessageLimit ?? 20;
  const proMessages = overrides.proMonthlyMessageLimit ?? 500;
  const maxMessages = overrides.maxMonthlyMessageLimit ?? 2500;
  const freeQuizzes = overrides.freeMonthlyQuizLimit ?? 3;

  return [
    {
      tier: 'FREE',
      name: 'Starter',
      shortName: 'Starter',
      badge: null,
      highlighted: false,
      audience: 'Exploring playbooks at your own pace',
      tagline: 'Essential course-scoped AI guidance for every enrolled playbook.',
      description:
        'Start reading immediately with cited AI Tutor answers and monthly chapter checks included on every course.',
      monthlyPriceIdr: 0,
      annualPriceIdr: 0,
      annualSavingsPercent: 0,
      ctaLabel: 'Continue with Starter',
      highlights: [
        `${freeMessages} course-scoped AI Tutor messages / month`,
        `${freeQuizzes} Auto-Quizzes / month (Standard difficulty)`,
        '4-chunk RAG context with clickable chapter citations',
        'Standard Tutor study mode',
        '10 requests / minute standard throughput'
      ],
      entitlements: {
        monthlyMessageLimit: freeMessages,
        monthlyQuizLimit: freeQuizzes,
        unlimitedQuizzes: false,
        ragTopK: 4,
        rateLimitPerMinute: 10,
        chapterSummary: false,
        exportStudyNotes: false,
        priorityModel: false,
        allowedStudyModes: ['STANDARD'],
        allowedQuizDifficulties: ['STANDARD']
      }
    },
    {
      tier: 'PRO',
      name: 'Builder Pro',
      shortName: 'AI Pro',
      badge: 'Most Popular',
      highlighted: true,
      audience: 'Engineers shipping production systems',
      tagline: 'Deep cross-chapter synthesis, executive briefs, and unlimited mastery checks.',
      description:
        'Built for active engineers who want instant architectural trade-offs, one-click chapter briefs, and unrestricted quizzes across all owned courses.',
      monthlyPriceIdr: proMonthly,
      annualPriceIdr: calculateAnnualPriceIdr(proMonthly, discountPercent),
      annualSavingsPercent: discountPercent,
      ctaLabel: 'Upgrade to Builder Pro',
      highlights: [
        `${proMessages.toLocaleString('en-US')} AI Tutor messages / month (25x Starter)`,
        'Unlimited Auto-Quizzes + Applied Scenario mode',
        'One-click Chapter Executive Briefs (TL;DR & gotchas)',
        'Architect Trade-Off Tutor mode for real-world tradeoffs',
        '7-chunk deep RAG synthesis + 20 req/min burst speed'
      ],
      entitlements: {
        monthlyMessageLimit: proMessages,
        monthlyQuizLimit: null,
        unlimitedQuizzes: true,
        ragTopK: 7,
        rateLimitPerMinute: 20,
        chapterSummary: true,
        exportStudyNotes: false,
        priorityModel: false,
        allowedStudyModes: ['STANDARD', 'ARCHITECT'],
        allowedQuizDifficulties: ['STANDARD', 'APPLIED']
      }
    },
    {
      tier: 'MAX',
      name: 'Staff Max',
      shortName: 'AI Max',
      badge: 'Power Learner',
      highlighted: false,
      audience: 'Staff engineers & high-intensity interview sprints',
      tagline: 'Full-course reasoning depth, staff interview drills, and exportable study sheets.',
      description:
        'Unlocks our deepest multi-chapter retrieval, staff-level interview probing, priority reasoning models, and downloadable Markdown cheat sheets.',
      monthlyPriceIdr: maxMonthly,
      annualPriceIdr: calculateAnnualPriceIdr(maxMonthly, discountPercent),
      annualSavingsPercent: discountPercent,
      ctaLabel: 'Go Staff Max',
      highlights: [
        `${maxMessages.toLocaleString('en-US')} AI Tutor messages / month (5x Pro)`,
        'Unlimited Auto-Quizzes + Staff Interview Drill difficulty',
        'Staff Interview Tutor mode with probing rubric feedback',
        'Export Chapter Executive Briefs to Markdown (.md)',
        '10-chunk full-course RAG + priority model + 30 req/min'
      ],
      entitlements: {
        monthlyMessageLimit: maxMessages,
        monthlyQuizLimit: null,
        unlimitedQuizzes: true,
        ragTopK: 10,
        rateLimitPerMinute: 30,
        chapterSummary: true,
        exportStudyNotes: true,
        priorityModel: true,
        allowedStudyModes: ['STANDARD', 'ARCHITECT', 'INTERVIEW'],
        allowedQuizDifficulties: ['STANDARD', 'APPLIED', 'INTERVIEW']
      }
    }
  ];
}

export const DEFAULT_PLAN_CATALOG: readonly PlanDefinition[] = buildPlanCatalog();

export function getPlanDefinition(
  tier: PlanTier,
  overrides: PlanPriceOverrides = {}
): PlanDefinition {
  const catalog = buildPlanCatalog(overrides);
  return catalog.find((plan) => plan.tier === tier) ?? catalog[0]!;
}

export function getPlanPriceIdr(
  tier: PlanTier,
  billingCycle: BillingCycle,
  overrides: PlanPriceOverrides = {}
): number {
  const plan = getPlanDefinition(tier, overrides);
  return billingCycle === 'ANNUAL' ? plan.annualPriceIdr : plan.monthlyPriceIdr;
}

export function getPlanRank(tier: PlanTier): number {
  switch (tier) {
    case 'FREE':
      return 0;
    case 'PRO':
      return 1;
    case 'MAX':
      return 2;
  }
}

export function canUseStudyMode(tier: PlanTier, mode: AiStudyMode): boolean {
  return getPlanDefinition(tier).entitlements.allowedStudyModes.includes(mode);
}

export function canUseQuizDifficulty(
  tier: PlanTier,
  difficulty: QuizDifficulty
): boolean {
  return getPlanDefinition(tier).entitlements.allowedQuizDifficulties.includes(difficulty);
}

export function canUseChapterSummary(tier: PlanTier): boolean {
  return getPlanDefinition(tier).entitlements.chapterSummary;
}

export function canExportStudyNotes(tier: PlanTier): boolean {
  return getPlanDefinition(tier).entitlements.exportStudyNotes;
}

export function isSubscriptionOrderType(orderType: OrderType): boolean {
  return orderType === 'AI_PRO_SUBSCRIPTION' || orderType === 'AI_MAX_SUBSCRIPTION';
}

export function getOrderTypeForPlanTier(tier: 'PRO' | 'MAX'): OrderType {
  return tier === 'MAX' ? 'AI_MAX_SUBSCRIPTION' : 'AI_PRO_SUBSCRIPTION';
}

export function resolvePlanTierFromOrder(
  orderType: OrderType,
  targetPlanTier?: PlanTier | null
): PlanTier | null {
  if (targetPlanTier && targetPlanTier !== 'FREE') {
    return targetPlanTier;
  }
  if (orderType === 'AI_MAX_SUBSCRIPTION') {
    return 'MAX';
  }
  if (orderType === 'AI_PRO_SUBSCRIPTION') {
    return 'PRO';
  }
  return null;
}

export function formatSubscriptionOrderLabel(
  orderType: OrderType,
  targetPlanTier?: PlanTier | null,
  billingCycle?: BillingCycle | null
): string {
  const resolvedTier = resolvePlanTierFromOrder(orderType, targetPlanTier) ?? 'PRO';
  const planName = resolvedTier === 'MAX' ? 'Tool School AI Max' : 'Tool School AI Pro';
  const cycleLabel = billingCycle === 'ANNUAL' ? 'Annual' : 'Monthly';
  return `${planName} (${cycleLabel})`;
}

export function buildPlanComparisonRows(
  overrides: PlanPriceOverrides = {}
): PlanComparisonRow[] {
  const catalog = buildPlanCatalog(overrides);
  const free = catalog[0]!;
  const pro = catalog[1]!;
  const max = catalog[2]!;

  return [
    {
      feature: 'Monthly AI Tutor messages',
      category: 'Tutor & Retrieval',
      values: {
        FREE: `${free.entitlements.monthlyMessageLimit} / month`,
        PRO: `${pro.entitlements.monthlyMessageLimit.toLocaleString('en-US')} / month`,
        MAX: `${max.entitlements.monthlyMessageLimit.toLocaleString('en-US')} / month`
      }
    },
    {
      feature: 'RAG context retrieval depth',
      category: 'Tutor & Retrieval',
      values: {
        FREE: `${free.entitlements.ragTopK} chunks / query`,
        PRO: `${pro.entitlements.ragTopK} chunks / query`,
        MAX: `${max.entitlements.ragTopK} chunks / query`
      }
    },
    {
      feature: 'AI Tutor study modes',
      category: 'Tutor & Retrieval',
      values: {
        FREE: 'Standard',
        PRO: 'Standard + Architect',
        MAX: 'Standard + Architect + Interview'
      }
    },
    {
      feature: 'Chapter Auto-Quizzes',
      category: 'Mastery & Study Tools',
      values: {
        FREE: `${free.entitlements.monthlyQuizLimit} / month`,
        PRO: 'Unlimited',
        MAX: 'Unlimited'
      }
    },
    {
      feature: 'Quiz difficulty levels',
      category: 'Mastery & Study Tools',
      values: {
        FREE: 'Standard',
        PRO: 'Standard + Applied',
        MAX: 'Standard + Applied + Interview'
      }
    },
    {
      feature: 'Chapter Executive Briefs',
      category: 'Mastery & Study Tools',
      values: {
        FREE: 'Not included',
        PRO: 'Included',
        MAX: 'Included'
      }
    },
    {
      feature: 'Markdown Study Sheet Export',
      category: 'Mastery & Study Tools',
      values: {
        FREE: 'Not included',
        PRO: 'Not included',
        MAX: 'One-click .md export'
      }
    },
    {
      feature: 'Burst rate limit',
      category: 'Speed & Intelligence',
      values: {
        FREE: `${free.entitlements.rateLimitPerMinute} req / min`,
        PRO: `${pro.entitlements.rateLimitPerMinute} req / min`,
        MAX: `${max.entitlements.rateLimitPerMinute} req / min`
      }
    },
    {
      feature: 'Priority reasoning model routing',
      category: 'Speed & Intelligence',
      values: {
        FREE: 'Standard model',
        PRO: 'Standard model',
        MAX: 'Priority reasoning tier'
      }
    }
  ];
}
