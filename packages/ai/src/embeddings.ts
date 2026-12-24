import { AI_TUNING } from './config';
import { hasRealOpenRouterKey } from './openrouter';

export const EMBEDDING_DIMENSIONS = AI_TUNING.embeddingDimensions;

export interface EmbeddingConfig {
  apiKey: string;
  model: string;
  appUrl?: string;
}

function hashToken(token: string, seed: number): number {
  let hash = 2166136261 ^ seed;
  for (let i = 0; i < token.length; i += 1) {
    hash ^= token.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function computeDeterministicEmbedding(text: string): number[] {
  const vector = new Float64Array(EMBEDDING_DIMENSIONS);
  const normalized = text.toLowerCase().replace(/[^a-z0-9\s]+/g, ' ');
  const words = normalized.split(/\s+/).filter((word) => word.length >= 2);

  for (const word of words) {
    const primaryIndex = hashToken(word, 17) % EMBEDDING_DIMENSIONS;
    const secondaryIndex = hashToken(word, 53) % EMBEDDING_DIMENSIONS;
    const sign = (hashToken(word, 97) & 1) === 0 ? 1 : -1;
    vector[primaryIndex] = (vector[primaryIndex] ?? 0) + sign * 1.5;
    vector[secondaryIndex] = (vector[secondaryIndex] ?? 0) + sign * 0.75;

    if (word.length >= 4) {
      for (let i = 0; i <= word.length - 3; i += 1) {
        const trigram = word.slice(i, i + 3);
        const triIndex = hashToken(trigram, 131) % EMBEDDING_DIMENSIONS;
        vector[triIndex] = (vector[triIndex] ?? 0) + 0.35;
      }
    }
  }

  let magnitudeSq = 0;
  for (let i = 0; i < EMBEDDING_DIMENSIONS; i += 1) {
    const value = vector[i] ?? 0;
    magnitudeSq += value * value;
  }

  const magnitude = Math.sqrt(magnitudeSq);
  if (magnitude === 0) {
    vector[0] = 1;
    return Array.from(vector);
  }

  const normalizedOut = new Array<number>(EMBEDDING_DIMENSIONS);
  for (let i = 0; i < EMBEDDING_DIMENSIONS; i += 1) {
    normalizedOut[i] = Number(((vector[i] ?? 0) / magnitude).toFixed(6));
  }
  return normalizedOut;
}

interface OpenRouterEmbeddingsResponse {
  data: Array<{
    index: number;
    embedding: number[];
  }>;
}

export async function generateEmbeddings(
  texts: string[],
  config: EmbeddingConfig
): Promise<number[][]> {
  if (texts.length === 0) {
    return [];
  }

  if (!hasRealOpenRouterKey(config.apiKey)) {
    return texts.map((item) => computeDeterministicEmbedding(item));
  }

  const batchSize = AI_TUNING.embeddingBatchSize;
  const allEmbeddings: number[][] = [];

  const RETRYABLE_STATUSES = new Set([408, 429, 502, 503, 504]);
  const maxRetries = 2;

  for (let offset = 0; offset < texts.length; offset += batchSize) {
    const batch = texts.slice(offset, offset + batchSize);
    let response: Response | null = null;
    let lastError: unknown;

    for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
      try {
        const res = await fetch('https://openrouter.ai/api/v1/embeddings', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${config.apiKey}`,
            'Content-Type': 'application/json',
            'HTTP-Referer': config.appUrl ?? 'http://localhost:3000',
            'X-Title': 'Tool School'
          },
          body: JSON.stringify({
            model: config.model,
            input: batch,
            dimensions: EMBEDDING_DIMENSIONS
          }),
          signal: AbortSignal.timeout(20_000)
        });

        if (attempt < maxRetries && RETRYABLE_STATUSES.has(res.status)) {
          await res.body?.cancel().catch(() => undefined);
          const delayMs = Math.round(
            Math.min(400 * 2 ** attempt, 4_000) * (0.5 + Math.random() * 0.5)
          );
          await new Promise((resolve) => setTimeout(resolve, delayMs));
          continue;
        }

        response = res;
        break;
      } catch (error) {
        lastError = error;
        if (attempt >= maxRetries) {
          throw error;
        }
        const delayMs = Math.round(
          Math.min(400 * 2 ** attempt, 4_000) * (0.5 + Math.random() * 0.5)
        );
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    }

    if (!response) {
      throw lastError ?? new Error('OpenRouter embedding request failed');
    }

    if (!response.ok) {
      const errorText = await response.text().catch(() => '');
      throw new Error(
        `OpenRouter embedding request failed (${response.status}): ${errorText}`
      );
    }

    const json = (await response.json()) as OpenRouterEmbeddingsResponse;
    const sorted = [...json.data].sort((a, b) => a.index - b.index);
    for (const item of sorted) {
      if (item.embedding.length !== EMBEDDING_DIMENSIONS) {
        throw new Error(
          `Expected ${EMBEDDING_DIMENSIONS}-dim embedding, received ${item.embedding.length}`
        );
      }
      allEmbeddings.push(item.embedding);
    }
  }

  return allEmbeddings;
}

export async function generateSingleEmbedding(
  text: string,
  config: EmbeddingConfig
): Promise<number[]> {
  const vectors = await generateEmbeddings([text], config);
  const first = vectors[0];
  if (!first) {
    throw new Error('Failed to generate query embedding');
  }
  return first;
}