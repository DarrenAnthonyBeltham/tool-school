import { createOpenRouter } from '@openrouter/ai-sdk-provider';
import {
  FALLBACK_MODEL_PRICING,
  resolveModelPricingMap,
  type ModelPricingPerMillion
} from './config';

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

export function estimateTokenCostUsd(
  model: string,
  promptTokens: number,
  completionTokens: number,
  pricingOverrides?: Record<string, ModelPricingPerMillion>
): string {
  const pricingMap =
    pricingOverrides ?? resolveModelPricingMap(process.env.OPENROUTER_MODEL_PRICING_JSON);
  const pricing = pricingMap[model] ?? FALLBACK_MODEL_PRICING;
  const promptCost = (Math.max(0, promptTokens) / 1_000_000) * pricing.promptUsd;
  const completionCost =
    (Math.max(0, completionTokens) / 1_000_000) * pricing.completionUsd;
  return (promptCost + completionCost).toFixed(6);
}
