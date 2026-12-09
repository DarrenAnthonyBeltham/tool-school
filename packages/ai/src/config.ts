export interface ModelPricingPerMillion {
  promptUsd: number;
  completionUsd: number;
}

function readEnvNumber(
  rawValue: string | undefined,
  fallback: number,
  min: number,
  max: number
): number {
  if (!rawValue) {
    return fallback;
  }
  const parsed = Number(rawValue);
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) {
    return fallback;
  }
  return parsed;
}

export function buildAiTuning(envSource: Record<string, string | undefined> = process.env) {
  return {
    chunkTargetChars: Math.round(
      readEnvNumber(envSource.AI_CHUNK_TARGET_CHARS, 2400, 400, 12000)
    ),
    chunkOverlapChars: Math.round(
      readEnvNumber(envSource.AI_CHUNK_OVERLAP_CHARS, 400, 0, 4000)
    ),
    embeddingDimensions: 1536,
    embeddingBatchSize: Math.round(
      readEnvNumber(envSource.AI_EMBEDDING_BATCH_SIZE, 32, 1, 256)
    ),
    retrieverDefaultTopK: 5,
    retrieverDefaultMinSimilarity: 0.12,
    tutorMinSimilarityLive: readEnvNumber(
      envSource.AI_TUTOR_MIN_SIMILARITY_LIVE,
      0.25,
      0,
      1
    ),
    tutorMinSimilarityFallback: readEnvNumber(
      envSource.AI_TUTOR_MIN_SIMILARITY_FALLBACK,
      0.14,
      0,
      1
    ),
    tutorMaxStepsStandard: Math.round(
      readEnvNumber(envSource.AI_TUTOR_MAX_STEPS_STANDARD, 4, 1, 12)
    ),
    tutorMaxStepsMaxTier: Math.round(
      readEnvNumber(envSource.AI_TUTOR_MAX_STEPS_MAX, 6, 1, 16)
    ),
    tutorFallbackExcerptCountDefault: 2,
    tutorFallbackExcerptCountInterview: 3,
    tutorFallbackSnippetMaxChars: Math.round(
      readEnvNumber(envSource.AI_TUTOR_FALLBACK_SNIPPET_CHARS, 420, 120, 2000)
    ),
    tutorFallbackChunkTokenEstimate: 140,
    quizMaxChapterChars: Math.round(
      readEnvNumber(envSource.AI_QUIZ_MAX_CHAPTER_CHARS, 18000, 2000, 100000)
    ),
    summaryMaxChapterChars: Math.round(
      readEnvNumber(envSource.AI_SUMMARY_MAX_CHAPTER_CHARS, 20000, 2000, 100000)
    ),
    charsPerTokenEstimate: 4
  } as const;
}

export const AI_TUNING = buildAiTuning();

export const DEFAULT_MODEL_PRICING_MAP: Record<string, ModelPricingPerMillion> = {
  'openrouter/free': { promptUsd: 0, completionUsd: 0 },
  'google/gemini-2.5-flash': { promptUsd: 0.15, completionUsd: 0.6 },
  'google/gemini-2.0-flash-001': { promptUsd: 0.1, completionUsd: 0.4 },
  'openai/gpt-4o-mini': { promptUsd: 0.15, completionUsd: 0.6 },
  'openai/gpt-4o': { promptUsd: 2.5, completionUsd: 10 },
  'nousresearch/hermes-3-llama-3.1-70b': { promptUsd: 0.3, completionUsd: 0.4 },
  'openai/text-embedding-3-small': { promptUsd: 0.02, completionUsd: 0 }
};

export const FALLBACK_MODEL_PRICING: ModelPricingPerMillion = {
  promptUsd: 0.2,
  completionUsd: 0.6
};

export function resolveModelPricingMap(
  pricingJson?: string | null
): Record<string, ModelPricingPerMillion> {
  if (!pricingJson) {
    return DEFAULT_MODEL_PRICING_MAP;
  }

  try {
    const parsed = JSON.parse(pricingJson) as Record<string, unknown>;
    const merged: Record<string, ModelPricingPerMillion> = {
      ...DEFAULT_MODEL_PRICING_MAP
    };
    for (const [modelId, value] of Object.entries(parsed)) {
      if (
        value &&
        typeof value === 'object' &&
        'promptUsd' in value &&
        'completionUsd' in value &&
        typeof value.promptUsd === 'number' &&
        typeof value.completionUsd === 'number'
      ) {
        merged[modelId] = {
          promptUsd: value.promptUsd,
          completionUsd: value.completionUsd
        };
      }
    }
    return merged;
  } catch {
    return DEFAULT_MODEL_PRICING_MAP;
  }
}
