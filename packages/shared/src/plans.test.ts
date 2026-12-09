import { describe, expect, it } from 'vitest';
import { COURSE_CATEGORIES } from './enums';
import {
  buildPlanCatalog,
  calculateAnnualPriceIdr,
  canExportStudyNotes,
  canUseChapterSummary,
  canUseQuizDifficulty,
  canUseStudyMode,
  formatSubscriptionOrderLabel,
  getPlanPriceIdr
} from './plans';
import { calculateOrderFees } from './schemas/billing';

describe('Multi-tier AI plan catalog and entitlements', () => {
  it('derives marketing highlights and multipliers dynamically from overrides', () => {
    const customCatalog = buildPlanCatalog({
      freeMonthlyMessageLimit: 10,
      proMonthlyMessageLimit: 100,
      maxMonthlyMessageLimit: 1000,
      freeRateLimitPerMinute: 8,
      proRateLimitPerMinute: 16,
      maxRateLimitPerMinute: 40
    });

    const pro = customCatalog.find((item) => item.tier === 'PRO')!;
    const max = customCatalog.find((item) => item.tier === 'MAX')!;
    expect(pro.highlights[0]).toContain('100 AI Tutor messages / month (10x)');
    expect(pro.highlights[4]).toContain('16 req/min');
    expect(max.highlights[0]).toContain('1,000 AI Tutor messages / month (10x)');
    expect(max.highlights[4]).toContain('40 req/min');
    expect(COURSE_CATEGORIES.length).toBeGreaterThanOrEqual(4);
  });

  it('calculates 20% annual savings rounded to nearest thousand IDR', () => {
    expect(calculateAnnualPriceIdr(149000, 20)).toBe(1430000);
    expect(calculateAnnualPriceIdr(349000, 20)).toBe(3350000);
    expect(calculateAnnualPriceIdr(0, 20)).toBe(0);
  });

  it('enforces tiered entitlements across FREE, PRO, and MAX', () => {
    const catalog = buildPlanCatalog();
    expect(catalog.map((item) => item.tier)).toEqual(['FREE', 'PRO', 'MAX']);

    expect(canUseStudyMode('FREE', 'STANDARD')).toBe(true);
    expect(canUseStudyMode('FREE', 'ARCHITECT')).toBe(false);
    expect(canUseStudyMode('PRO', 'ARCHITECT')).toBe(true);
    expect(canUseStudyMode('PRO', 'INTERVIEW')).toBe(false);
    expect(canUseStudyMode('MAX', 'INTERVIEW')).toBe(true);

    expect(canUseQuizDifficulty('FREE', 'APPLIED')).toBe(false);
    expect(canUseQuizDifficulty('PRO', 'APPLIED')).toBe(true);
    expect(canUseQuizDifficulty('PRO', 'INTERVIEW')).toBe(false);
    expect(canUseQuizDifficulty('MAX', 'INTERVIEW')).toBe(true);

    expect(canUseChapterSummary('FREE')).toBe(false);
    expect(canUseChapterSummary('PRO')).toBe(true);
    expect(canUseChapterSummary('MAX')).toBe(true);

    expect(canExportStudyNotes('FREE')).toBe(false);
    expect(canExportStudyNotes('PRO')).toBe(false);
    expect(canExportStudyNotes('MAX')).toBe(true);
  });

  it('formats subscription order labels and assigns 100% platform fee to AI Max', () => {
    expect(getPlanPriceIdr('MAX', 'ANNUAL')).toBe(3350000);
    expect(
      formatSubscriptionOrderLabel('AI_MAX_SUBSCRIPTION', 'MAX', 'ANNUAL')
    ).toBe('Tool School Staff Max (Annual)');
    expect(calculateOrderFees(349000, 'AI_MAX_SUBSCRIPTION', 10)).toEqual({
      amountIdr: 349000,
      platformFeeIdr: 349000,
      creatorNetIdr: 0
    });
  });
});
