import { describe, expect, it } from 'vitest';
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
    ).toBe('Tool School AI Max (Annual)');
    expect(calculateOrderFees(349000, 'AI_MAX_SUBSCRIPTION', 10)).toEqual({
      amountIdr: 349000,
      platformFeeIdr: 349000,
      creatorNetIdr: 0
    });
  });
});
