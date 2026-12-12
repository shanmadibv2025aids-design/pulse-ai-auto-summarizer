import { env } from '../config/env.js'
import { OpenRouterError } from './openRouterService.js'

export const LOCAL_EMBEDDING_MODEL = 'local-ngram-v1'
export const LOCAL_EMBEDDING_DIMENSIONS = 1024
const EMBEDDING_BATCH_SIZE = 20

interface OpenRouterEmbeddingResponse {
  error?: {
    message?: string
  }
  data?: Array<{
    index?: number
    embedding?: number[]
  }>
}

export interface EmbeddingBatchResult {
  embeddings: number[][]
  model: string
  dimensions: number
}

function fnv1aHash(input: string, seed: number): number {
  let hash = 2166136261 ^ seed
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

/**
 * Generates a deterministic L2-normalized 1024-dimension vector using
 * signed feature hashing over unigrams, bigrams, and character trigrams.
 * Used when EMBEDDING_PROVIDER is 'local' or as an automatic fallback in 'auto' mode.
 */
export function generateLocalEmbedding(text: string): number[] {
  const vector = new Array<number>(LOCAL_EMBEDDING_DIMENSIONS).fill(0)
  const normalized = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

  if (!normalized) {
    vector[0] = 1
    return vector
  }

  const words = normalized.split(' ').filter((word) => word.length > 0)
  const featureCounts = new Map<string, number>()

  for (let i = 0; i < words.length; i++) {
    const word = words[i]
    if (!word) continue

    const unigram = `w:${word}`
    featureCounts.set(unigram, (featureCounts.get(unigram) ?? 0) + 1.5)

    const nextWord = words[i + 1]
    if (nextWord) {
      const bigram = `b:${word}_${nextWord}`
      featureCounts.set(bigram, (featureCounts.get(bigram) ?? 0) + 1.2)
    }

    if (word.length >= 3) {
      const padded = `^${word}$`
      for (let j = 0; j <= padded.length - 3; j++) {
        const trigram = `c:${padded.slice(j, j + 3)}`
        featureCounts.set(trigram, (featureCounts.get(trigram) ?? 0) + 0.5)
      }
    }
  }

  for (const [feature, weight] of featureCounts.entries()) {
    const index = fnv1aHash(feature, 0x9e3779b9) % LOCAL_EMBEDDING_DIMENSIONS
    const sign = (fnv1aHash(feature, 0x85ebca6b) & 1) === 0 ? 1 : -1
    const tf = 1 + Math.log(weight)
    vector[index] = (vector[index] ?? 0) + sign * tf
  }

  let normSquared = 0
  for (const val of vector) {
    normSquared += val * val
  }

  const norm = Math.sqrt(normSquared)
  if (norm === 0) {
    vector[0] = 1
    return vector
  }

  return vector.map((val) => val / norm)
}

async function fetchOpenRouterEmbeddingBatch(
  texts: string[],
  model: string
): Promise<number[][]> {
  let response: Response

  try {
    response = await fetch('https://openrouter.ai/api/v1/embeddings', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.OPENROUTER_API_KEY.trim()}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': env.CLIENT_URL,
        'X-OpenRouter-Title': 'PulseWorks AI',
      },
      body: JSON.stringify({
        model,
        input: texts,
      }),
      signal: AbortSignal.timeout(30000),
    })
  } catch (error) {
    if (
      error instanceof Error &&
      (error.name === 'TimeoutError' || error.name === 'AbortError')
    ) {
      throw new OpenRouterError(
        'The embedding service took too long to respond. Please try again.',
        504
      )
    }

    throw new OpenRouterError('Unable to connect to the embedding service.', 502)
  }

  let data: OpenRouterEmbeddingResponse

  try {
    data = (await response.json()) as OpenRouterEmbeddingResponse
  } catch {
    throw new OpenRouterError(
      'The embedding service returned an invalid response.',
      502
    )
  }

  if (!response.ok || data.error || !Array.isArray(data.data)) {
    const statusCode = response.status === 429 ? 429 : 502
    throw new OpenRouterError(
      data.error?.message ||
        'The embedding service could not generate embeddings.',
      statusCode
    )
  }

  const sorted = [...data.data].sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
  const embeddings = sorted.map((item) => item.embedding)

  if (
    embeddings.length !== texts.length ||
    embeddings.some(
      (vec) =>
        !Array.isArray(vec) ||
        vec.length === 0 ||
        vec.some((value) => typeof value !== 'number' || !Number.isFinite(value))
    )
  ) {
    throw new OpenRouterError(
      'The embedding service returned malformed vector data.',
      502
    )
  }

  return embeddings as number[][]
}

async function generateOpenRouterEmbeddings(
  texts: string[],
  model: string
): Promise<EmbeddingBatchResult> {
  const allEmbeddings: number[][] = []

  for (let i = 0; i < texts.length; i += EMBEDDING_BATCH_SIZE) {
    const batch = texts.slice(i, i + EMBEDDING_BATCH_SIZE)
    const batchVectors = await fetchOpenRouterEmbeddingBatch(batch, model)
    allEmbeddings.push(...batchVectors)
  }

  const dimensions = allEmbeddings[0]?.length ?? 0
  if (dimensions === 0) {
    throw new OpenRouterError('Embedding vectors cannot be empty.', 502)
  }

  return {
    embeddings: allEmbeddings,
    model,
    dimensions,
  }
}

export async function generateEmbeddings(
  texts: string[],
  preferredModel?: string
): Promise<EmbeddingBatchResult> {
  if (texts.length === 0) {
    throw new Error('At least one text chunk is required to generate embeddings.')
  }

  if (
    preferredModel === LOCAL_EMBEDDING_MODEL ||
    env.EMBEDDING_PROVIDER === 'local'
  ) {
    return {
      embeddings: texts.map(generateLocalEmbedding),
      model: LOCAL_EMBEDDING_MODEL,
      dimensions: LOCAL_EMBEDDING_DIMENSIONS,
    }
  }

  const targetModel = preferredModel || env.OPENROUTER_EMBEDDING_MODEL

  try {
    return await generateOpenRouterEmbeddings(texts, targetModel)
  } catch (error) {
    if (env.EMBEDDING_PROVIDER === 'openrouter' || preferredModel) {
      throw error
    }

    console.warn(
      'OpenRouter embeddings unavailable, falling back to local vector embeddings:',
      error instanceof Error ? error.message : error
    )

    return {
      embeddings: texts.map(generateLocalEmbedding),
      model: LOCAL_EMBEDDING_MODEL,
      dimensions: LOCAL_EMBEDDING_DIMENSIONS,
    }
  }
}
