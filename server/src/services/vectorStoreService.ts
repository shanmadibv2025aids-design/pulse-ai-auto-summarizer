import mongoose, { Types } from 'mongoose'

import { env } from '../config/env.js'
import { DocumentChunk } from '../models/DocumentChunk.js'

export type ActiveVectorStore = 'mongodb' | 'pinecone'

export interface VectorChunkInput {
  documentId: Types.ObjectId
  uploadedBy: Types.ObjectId
  documentName: string
  chunkIndex: number
  content: string
  embedding: number[]
  embeddingModel: string
  embeddingDimensions: number
  tokenEstimate: number
}

export interface RetrievedChunk {
  documentId: string
  documentName: string
  chunkIndex: number
  content: string
  score: number
}

export interface VectorSearchParams {
  documentIds: Types.ObjectId[]
  queryEmbedding: number[]
  embeddingModel: string
  topK?: number
}

export function getActiveVectorStore(): ActiveVectorStore {
  if (
    env.VECTOR_STORE === 'pinecone' &&
    env.PINECONE_API_KEY?.trim() &&
    env.PINECONE_INDEX_HOST?.trim()
  ) {
    return 'pinecone'
  }

  return 'mongodb'
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || a.length !== b.length) {
    return 0
  }

  let dot = 0
  let normA = 0
  let normB = 0

  for (let i = 0; i < a.length; i++) {
    const va = a[i] ?? 0
    const vb = b[i] ?? 0
    dot += va * vb
    normA += va * va
    normB += vb * vb
  }

  const denominator = Math.sqrt(normA) * Math.sqrt(normB)
  if (denominator === 0) {
    return 0
  }

  return dot / denominator
}

function getPineconeConfig(): { apiKey: string; host: string; namespace: string } {
  const apiKey = env.PINECONE_API_KEY?.trim()
  const host = env.PINECONE_INDEX_HOST?.trim().replace(/\/+$/, '')

  if (!apiKey || !host) {
    throw new Error(
      'Pinecone is selected as VECTOR_STORE, but PINECONE_API_KEY or PINECONE_INDEX_HOST is missing.'
    )
  }

  return {
    apiKey,
    host,
    namespace: env.PINECONE_NAMESPACE,
  }
}

async function upsertChunksToPinecone(chunks: VectorChunkInput[]): Promise<void> {
  const { apiKey, host, namespace } = getPineconeConfig()
  const batchSize = 100

  for (let i = 0; i < chunks.length; i += batchSize) {
    const batch = chunks.slice(i, i + batchSize)
    const vectors = batch.map((chunk) => ({
      id: `${chunk.documentId.toString()}:${chunk.chunkIndex}`,
      values: chunk.embedding,
      metadata: {
        documentId: chunk.documentId.toString(),
        uploadedBy: chunk.uploadedBy.toString(),
        documentName: chunk.documentName,
        chunkIndex: chunk.chunkIndex,
        content: chunk.content,
        embeddingModel: chunk.embeddingModel,
      },
    }))

    const response = await fetch(`${host}/vectors/upsert`, {
      method: 'POST',
      headers: {
        'Api-Key': apiKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ vectors, namespace }),
      signal: AbortSignal.timeout(30000),
    })

    if (!response.ok) {
      const errorText = await response.text().catch(() => '')
      throw new Error(`Pinecone upsert failed (${response.status}): ${errorText}`)
    }
  }
}

async function queryPinecone(
  params: VectorSearchParams
): Promise<RetrievedChunk[]> {
  const { apiKey, host, namespace } = getPineconeConfig()
  const topK = params.topK ?? 5
  const docIdStrings = params.documentIds.map((id) => id.toString())

  const response = await fetch(`${host}/query`, {
    method: 'POST',
    headers: {
      'Api-Key': apiKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      namespace,
      vector: params.queryEmbedding,
      topK,
      includeMetadata: true,
      filter: {
        documentId: { $in: docIdStrings },
      },
    }),
    signal: AbortSignal.timeout(30000),
  })

  if (!response.ok) {
    const errorText = await response.text().catch(() => '')
    throw new Error(`Pinecone query failed (${response.status}): ${errorText}`)
  }

  const payload = (await response.json()) as {
    matches?: Array<{
      score?: number
      metadata?: {
        documentId?: string
        documentName?: string
        chunkIndex?: number
        content?: string
      }
    }>
  }

  return (payload.matches ?? [])
    .filter((match) => match.metadata?.content)
    .map((match) => ({
      documentId: match.metadata?.documentId ?? '',
      documentName: match.metadata?.documentName ?? 'Document',
      chunkIndex: match.metadata?.chunkIndex ?? 0,
      content: match.metadata?.content ?? '',
      score: typeof match.score === 'number' ? match.score : 0,
    }))
}

async function deleteFromPinecone(documentId: string): Promise<void> {
  const { apiKey, host, namespace } = getPineconeConfig()

  const response = await fetch(`${host}/vectors/delete`, {
    method: 'POST',
    headers: {
      'Api-Key': apiKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      namespace,
      filter: { documentId: { $eq: documentId } },
    }),
    signal: AbortSignal.timeout(30000),
  })

  if (!response.ok) {
    const errorText = await response.text().catch(() => '')
    throw new Error(`Pinecone delete failed (${response.status}): ${errorText}`)
  }
}

async function searchMongoAtlasVectorIndex(
  params: VectorSearchParams
): Promise<RetrievedChunk[]> {
  const topK = params.topK ?? 5

  const results = await DocumentChunk.aggregate<{
    documentId: mongoose.Types.ObjectId
    documentName: string
    chunkIndex: number
    content: string
    score: number
  }>([
    {
      $vectorSearch: {
        index: env.MONGODB_VECTOR_INDEX,
        path: 'embedding',
        queryVector: params.queryEmbedding,
        numCandidates: Math.max(topK * 15, 60),
        limit: topK,
        filter: {
          documentId: { $in: params.documentIds },
          embeddingDimensions: params.queryEmbedding.length,
        },
      },
    },
    {
      $project: {
        _id: 0,
        documentId: 1,
        documentName: 1,
        chunkIndex: 1,
        content: 1,
        score: { $meta: 'vectorSearchScore' },
      },
    },
  ])

  return results.map((item) => ({
    documentId: item.documentId.toString(),
    documentName: item.documentName,
    chunkIndex: item.chunkIndex,
    content: item.content,
    score: item.score,
  }))
}

async function searchMongoCosineFallback(
  params: VectorSearchParams
): Promise<RetrievedChunk[]> {
  const topK = params.topK ?? 5

  const chunks = await DocumentChunk.find({
    documentId: { $in: params.documentIds },
    embeddingDimensions: params.queryEmbedding.length,
  })
    .select('documentId documentName chunkIndex content embedding')
    .lean()

  const scored = chunks.map((chunk) => ({
    documentId: chunk.documentId.toString(),
    documentName: chunk.documentName,
    chunkIndex: chunk.chunkIndex,
    content: chunk.content,
    score: cosineSimilarity(params.queryEmbedding, chunk.embedding),
  }))

  scored.sort((a, b) => b.score - a.score)
  return scored.slice(0, topK)
}

export async function upsertDocumentChunks(
  chunks: VectorChunkInput[]
): Promise<ActiveVectorStore> {
  if (chunks.length === 0) {
    return getActiveVectorStore()
  }

  const store = getActiveVectorStore()

  if (store === 'pinecone') {
    await upsertChunksToPinecone(chunks)
    // Persist chunk text & metadata in MongoDB for fast inspection while vectors live in Pinecone
    await DocumentChunk.insertMany(
      chunks.map((chunk) => ({
        ...chunk,
        embedding: [],
      }))
    )
    return 'pinecone'
  }

  await DocumentChunk.insertMany(chunks)
  return 'mongodb'
}

export async function searchSimilarChunks(
  params: VectorSearchParams,
  preferredStore?: ActiveVectorStore
): Promise<{ chunks: RetrievedChunk[]; vectorStore: ActiveVectorStore }> {
  if (params.documentIds.length === 0) {
    return { chunks: [], vectorStore: preferredStore ?? getActiveVectorStore() }
  }

  const store = preferredStore ?? getActiveVectorStore()

  if (store === 'pinecone' && getActiveVectorStore() === 'pinecone') {
    const chunks = await queryPinecone(params)
    return { chunks, vectorStore: 'pinecone' }
  }

  try {
    const atlasResults = await searchMongoAtlasVectorIndex(params)
    if (atlasResults.length > 0) {
      return { chunks: atlasResults, vectorStore: 'mongodb' }
    }
  } catch (error) {
    // Atlas $vectorSearch requires a provisioned Atlas Search index.
    // Gracefully fall back to in-process cosine similarity when unavailable (e.g. local MongoDB or unindexed cluster).
    console.warn(
      'MongoDB Atlas $vectorSearch unavailable, using cosine similarity fallback:',
      error instanceof Error ? error.message : error
    )
  }

  const fallbackChunks = await searchMongoCosineFallback(params)
  return { chunks: fallbackChunks, vectorStore: 'mongodb' }
}

export async function deleteDocumentVectors(
  documentId: string,
  storedVectorStore?: ActiveVectorStore
): Promise<void> {
  if (
    (storedVectorStore === 'pinecone' || getActiveVectorStore() === 'pinecone') &&
    env.PINECONE_API_KEY?.trim() &&
    env.PINECONE_INDEX_HOST?.trim()
  ) {
    await deleteFromPinecone(documentId)
  }

  await DocumentChunk.deleteMany({
    documentId: new mongoose.Types.ObjectId(documentId),
  })
}
