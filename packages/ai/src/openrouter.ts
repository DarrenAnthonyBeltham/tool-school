import { createOpenRouter } from '@openrouter/ai-sdk-provider';

export interface OpenRouterConfig {
  apiKey: string;
  appUrl?: string;
  appTitle?: string;
}

export function hasRealOpenRouterKey(apiKey: string | undefined): boolean {
  if (!apiKey) {
    return false;
  }
  const trimmed = apiKey.trim();
  if (trimmed.length < 12) {
    return false;
  }
  return !trimmed.startsWith('replace-with-');
}

export function createOpenRouterClient(config: OpenRouterConfig) {
  return createOpenRouter({
    apiKey: config.apiKey,
    headers: {
      'HTTP-Referer': config.appUrl ?? 'http://localhost:3000',
      'X-Title': config.appTitle ?? 'Tool School'
    }
  });
}

interface ModelPricingPerMillion {
  promptUsd: number;
  completionUsd: number;
}

const MODEL_PRICING_MAP: Record<string, ModelPricingPerMillion> = {
  'google/gemini-2.5-flash': { promptUsd: 0.15, completionUsd: 0.6 },
  'google/gemini-2.0-flash-001': { promptUsd: 0.1, completionUsd: 0.4 },
  'openai/gpt-4o-mini': { promptUsd: 0.15, completionUsd: 0.6 },
  'openai/gpt-4o': { promptUsd: 2.5, completionUsd: 10 },
  'nousresearch/hermes-3-llama-3.1-70b': { promptUsd: 0.3, completionUsd: 0.4 },
  'openai/text-embedding-3-small': { promptUsd: 0.02, completionUsd: 0 }
};

export function estimateTokenCostUsd(
  model: string,
  promptTokens: number,
  completionTokens: number
): string {
  const pricing = MODEL_PRICING_MAP[model] ?? { promptUsd: 0.2, completionUsd: 0.6 };
  const promptCost = (Math.max(0, promptTokens) / 1_000_000) * pricing.promptUsd;
  const completionCost =
    (Math.max(0, completionTokens) / 1_000_000) * pricing.completionUsd;
  return (promptCost + completionCost).toFixed(6);
}