import { describe, expect, it } from 'vitest';
import {
  AI_TUNING,
  buildAiTuning,
  FALLBACK_MODEL_PRICING,
  resolveModelPricingMap
} from './config';
import { estimateTokenCostUsd } from './openrouter';

describe('AI config and model pricing', () => {
  it('exposes centralized AI tuning constants with env overrides', () => {
    expect(AI_TUNING.chunkTargetChars).toBe(2400);
    expect(AI_TUNING.chunkOverlapChars).toBe(400);
    expect(AI_TUNING.tutorMaxStepsMaxTier).toBeGreaterThan(AI_TUNING.tutorMaxStepsStandard);

    const custom = buildAiTuning({
      AI_CHUNK_TARGET_CHARS: '3000',
      AI_TUTOR_MIN_SIMILARITY_LIVE: '0.32',
      AI_TUTOR_MAX_STEPS_MAX: '8'
    });
    expect(custom.chunkTargetChars).toBe(3000);
    expect(custom.tutorMinSimilarityLive).toBe(0.32);
    expect(custom.tutorMaxStepsMaxTier).toBe(8);
  });

  it('merges OPENROUTER_MODEL_PRICING_JSON overrides cleanly', () => {
    const merged = resolveModelPricingMap(
      JSON.stringify({
        'custom/reasoning-pro': { promptUsd: 1.5, completionUsd: 4.5 },
        invalid: { promptUsd: 'bad' }
      })
    );

    expect(merged['custom/reasoning-pro']).toEqual({ promptUsd: 1.5, completionUsd: 4.5 });
    expect(merged['openrouter/free']).toEqual({ promptUsd: 0, completionUsd: 0 });
    expect(estimateTokenCostUsd('custom/reasoning-pro', 1_000_000, 1_000_000, merged)).toBe(
      '6.000000'
    );
    expect(estimateTokenCostUsd('unknown/model', 1_000_000, 0, merged)).toBe(
      FALLBACK_MODEL_PRICING.promptUsd.toFixed(6)
    );
  });
});
