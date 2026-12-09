import {
  buildPlanCatalog,
  buildPlanComparisonRows,
  getPlanDefinition,
  getPlanPriceIdr,
  type BillingCycle,
  type PlanComparisonRow,
  type PlanDefinition,
  type PlanPriceOverrides,
  type PlanTier
} from '@tool-school/shared';
import { env } from '../env';

export function getPlanOverridesFromEnv(): PlanPriceOverrides {
  return {
    proMonthlyPriceIdr: env.AI_PRO_PRICE_IDR,
    maxMonthlyPriceIdr: env.AI_MAX_PRICE_IDR,
    annualDiscountPercent: env.AI_ANNUAL_DISCOUNT_PERCENT,
    freeMonthlyMessageLimit: env.AI_FREE_MONTHLY_MESSAGE_LIMIT,
    proMonthlyMessageLimit: env.AI_PRO_MONTHLY_MESSAGE_LIMIT,
    maxMonthlyMessageLimit: env.AI_MAX_MONTHLY_MESSAGE_LIMIT,
    freeMonthlyQuizLimit: env.AI_FREE_MONTHLY_QUIZ_LIMIT
  };
}

export function getApiPlanCatalog(): PlanDefinition[] {
  return buildPlanCatalog(getPlanOverridesFromEnv());
}

export function getApiPlanDefinition(tier: PlanTier): PlanDefinition {
  return getPlanDefinition(tier, getPlanOverridesFromEnv());
}

export function getApiPlanPriceIdr(tier: PlanTier, billingCycle: BillingCycle): number {
  return getPlanPriceIdr(tier, billingCycle, getPlanOverridesFromEnv());
}

export function getApiPlanComparisonRows(): PlanComparisonRow[] {
  return buildPlanComparisonRows(getPlanOverridesFromEnv());
}
