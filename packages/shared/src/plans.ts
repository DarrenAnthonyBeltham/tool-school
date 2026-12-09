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
  freeRateLimitPerMinute?: number;
  proRateLimitPerMinute?: number;
  maxRateLimitPerMinute?: number;
}

export const PLAN_DEFAULTS = {
  proMonthlyPriceIdr: 149000,
  maxMonthlyPriceIdr: 349000,
  annualDiscountPercent: 20,
  freeMonthlyMessageLimit: 20,
  proMonthlyMessageLimit: 500,
  maxMonthlyMessageLimit: 2500,
  freeMonthlyQuizLimit: 3,
  freeRagTopK: 4,
  proRagTopK: 7,
  maxRagTopK: 10,
  freeRateLimitPerMinute: 10,
  proRateLimitPerMinute: 20,
  maxRateLimitPerMinute: 30
} as const;

export function calculateAnnualPriceIdr(
  monthlyPriceIdr: number,
  discountPercent: number = PLAN_DEFAULTS.annualDiscountPercent
): number {
  if (monthlyPriceIdr <= 0) {
    return 0;
  }
  const rawAnnual = monthlyPriceIdr * 12 * ((100 - discountPercent) / 100);
  return Math.round(rawAnnual / 1000) * 1000;
}

function formatMultiplier(target: number, baseline: number): string {
  if (baseline <= 0 || target <= baseline) {
    return '';
  }
  const ratio = target / baseline;
  const rounded = Number.isInteger(ratio) ? String(ratio) : ratio.toFixed(1);
  return ` (${rounded}x)`;
}

export function buildPlanCatalog(overrides: PlanPriceOverrides = {}): PlanDefinition[] {
  const proMonthly = overrides.proMonthlyPriceIdr ?? PLAN_DEFAULTS.proMonthlyPriceIdr;
  const maxMonthly = overrides.maxMonthlyPriceIdr ?? PLAN_DEFAULTS.maxMonthlyPriceIdr;
  const discountPercent =
    overrides.annualDiscountPercent ?? PLAN_DEFAULTS.annualDiscountPercent;
  const freeMessages =
    overrides.freeMonthlyMessageLimit ?? PLAN_DEFAULTS.freeMonthlyMessageLimit;
  const proMessages =
    overrides.proMonthlyMessageLimit ?? PLAN_DEFAULTS.proMonthlyMessageLimit;
  const maxMessages =
    overrides.maxMonthlyMessageLimit ?? PLAN_DEFAULTS.maxMonthlyMessageLimit;
  const freeQuizzes =
    overrides.freeMonthlyQuizLimit ?? PLAN_DEFAULTS.freeMonthlyQuizLimit;
  const freeRateLimit =
    overrides.freeRateLimitPerMinute ?? PLAN_DEFAULTS.freeRateLimitPerMinute;
  const proRateLimit =
    overrides.proRateLimitPerMinute ?? PLAN_DEFAULTS.proRateLimitPerMinute;
  const maxRateLimit =
    overrides.maxRateLimitPerMinute ?? PLAN_DEFAULTS.maxRateLimitPerMinute;

  const freeEntitlements: PlanEntitlements = {
    monthlyMessageLimit: freeMessages,
    monthlyQuizLimit: freeQuizzes,
    unlimitedQuizzes: false,
    ragTopK: PLAN_DEFAULTS.freeRagTopK,
    rateLimitPerMinute: freeRateLimit,
    chapterSummary: false,
    exportStudyNotes: false,
    priorityModel: false,
    allowedStudyModes: ['STANDARD'],
    allowedQuizDifficulties: ['STANDARD']
  };

  const proEntitlements: PlanEntitlements = {
    monthlyMessageLimit: proMessages,
    monthlyQuizLimit: null,
    unlimitedQuizzes: true,
    ragTopK: PLAN_DEFAULTS.proRagTopK,
    rateLimitPerMinute: proRateLimit,
    chapterSummary: true,
    exportStudyNotes: false,
    priorityModel: false,
    allowedStudyModes: ['STANDARD', 'ARCHITECT'],
    allowedQuizDifficulties: ['STANDARD', 'APPLIED']
  };

  const maxEntitlements: PlanEntitlements = {
    monthlyMessageLimit: maxMessages,
    monthlyQuizLimit: null,
    unlimitedQuizzes: true,
    ragTopK: PLAN_DEFAULTS.maxRagTopK,
    rateLimitPerMinute: maxRateLimit,
    chapterSummary: true,
    exportStudyNotes: true,
    priorityModel: true,
    allowedStudyModes: ['STANDARD', 'ARCHITECT', 'INTERVIEW'],
    allowedQuizDifficulties: ['STANDARD', 'APPLIED', 'INTERVIEW']
  };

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
        `${freeEntitlements.monthlyMessageLimit} course-scoped AI Tutor messages / month`,
        `${freeEntitlements.monthlyQuizLimit} Auto-Quizzes / month (Standard difficulty)`,
        `${freeEntitlements.ragTopK}-chunk RAG context with clickable chapter citations`,
        'Standard Tutor study mode',
        `${freeEntitlements.rateLimitPerMinute} requests / minute standard throughput`
      ],
      entitlements: freeEntitlements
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
        `${proEntitlements.monthlyMessageLimit.toLocaleString('en-US')} AI Tutor messages / month${formatMultiplier(proEntitlements.monthlyMessageLimit, freeEntitlements.monthlyMessageLimit)}`,
        'Unlimited Auto-Quizzes + Applied Scenario mode',
        'One-click Chapter Executive Briefs (TL;DR & gotchas)',
        'Architect Trade-Off Tutor mode for real-world tradeoffs',
        `${proEntitlements.ragTopK}-chunk deep RAG synthesis + ${proEntitlements.rateLimitPerMinute} req/min burst speed`
      ],
      entitlements: proEntitlements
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
        `${maxEntitlements.monthlyMessageLimit.toLocaleString('en-US')} AI Tutor messages / month${formatMultiplier(maxEntitlements.monthlyMessageLimit, proEntitlements.monthlyMessageLimit)}`,
        'Unlimited Auto-Quizzes + Staff Interview Drill difficulty',
        'Staff Interview Tutor mode with probing rubric feedback',
        'Export Chapter Executive Briefs to Markdown (.md)',
        `${maxEntitlements.ragTopK}-chunk full-course RAG + priority model + ${maxEntitlements.rateLimitPerMinute} req/min`
      ],
      entitlements: maxEntitlements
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
  const planName = getPlanDefinition(resolvedTier).name;
  const cycleLabel = billingCycle === 'ANNUAL' ? 'Annual' : 'Monthly';
  return `Tool School ${planName} (${cycleLabel})`;
}

const STUDY_MODE_LABELS: Record<AiStudyMode, string> = {
  STANDARD: 'Standard',
  ARCHITECT: 'Architect',
  INTERVIEW: 'Interview'
};

const QUIZ_DIFFICULTY_LABELS: Record<QuizDifficulty, string> = {
  STANDARD: 'Standard',
  APPLIED: 'Applied',
  INTERVIEW: 'Interview'
};

function formatStudyModesLabel(modes: readonly AiStudyMode[]): string {
  return modes.map((mode) => STUDY_MODE_LABELS[mode]).join(' + ');
}

function formatQuizDifficultiesLabel(difficulties: readonly QuizDifficulty[]): string {
  return difficulties.map((difficulty) => QUIZ_DIFFICULTY_LABELS[difficulty]).join(' + ');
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
        FREE: formatStudyModesLabel(free.entitlements.allowedStudyModes),
        PRO: formatStudyModesLabel(pro.entitlements.allowedStudyModes),
        MAX: formatStudyModesLabel(max.entitlements.allowedStudyModes)
      }
    },
    {
      feature: 'Chapter Auto-Quizzes',
      category: 'Mastery & Study Tools',
      values: {
        FREE: free.entitlements.unlimitedQuizzes
          ? 'Unlimited'
          : `${free.entitlements.monthlyQuizLimit} / month`,
        PRO: pro.entitlements.unlimitedQuizzes
          ? 'Unlimited'
          : `${pro.entitlements.monthlyQuizLimit} / month`,
        MAX: max.entitlements.unlimitedQuizzes
          ? 'Unlimited'
          : `${max.entitlements.monthlyQuizLimit} / month`
      }
    },
    {
      feature: 'Quiz difficulty levels',
      category: 'Mastery & Study Tools',
      values: {
        FREE: formatQuizDifficultiesLabel(free.entitlements.allowedQuizDifficulties),
        PRO: formatQuizDifficultiesLabel(pro.entitlements.allowedQuizDifficulties),
        MAX: formatQuizDifficultiesLabel(max.entitlements.allowedQuizDifficulties)
      }
    },
    {
      feature: 'Chapter Executive Briefs',
      category: 'Mastery & Study Tools',
      values: {
        FREE: free.entitlements.chapterSummary ? 'Included' : 'Not included',
        PRO: pro.entitlements.chapterSummary ? 'Included' : 'Not included',
        MAX: max.entitlements.chapterSummary ? 'Included' : 'Not included'
      }
    },
    {
      feature: 'Markdown Study Sheet Export',
      category: 'Mastery & Study Tools',
      values: {
        FREE: free.entitlements.exportStudyNotes ? 'One-click .md export' : 'Not included',
        PRO: pro.entitlements.exportStudyNotes ? 'One-click .md export' : 'Not included',
        MAX: max.entitlements.exportStudyNotes ? 'One-click .md export' : 'Not included'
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
        FREE: free.entitlements.priorityModel ? 'Priority reasoning tier' : 'Standard model',
        PRO: pro.entitlements.priorityModel ? 'Priority reasoning tier' : 'Standard model',
        MAX: max.entitlements.priorityModel ? 'Priority reasoning tier' : 'Standard model'
      }
    }
  ];
}
