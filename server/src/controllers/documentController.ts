import path from 'node:path'
import type { RequestHandler } from 'express'
import mongoose, { Types } from 'mongoose'

import { env } from '../config/env.js'
import {
  WorkspaceDocument,
  type DocumentExtension,
} from '../models/WorkspaceDocument.js'
import { DocumentQaMessage } from '../models/DocumentQaMessage.js'
import type { AskDocumentQuestionInput } from '../schemas/documentSchema.js'
import {
  chunkDocumentText,
  extractTextFromDocument,
} from '../services/documentParserService.js'
import { generateEmbeddings } from '../services/embeddingService.js'
import {
  answerDocumentQuestionWithAI,
  OpenRouterError,
} from '../services/openRouterService.js'
import {
  deleteDocumentVectors,
  getActiveVectorStore,
  searchSimilarChunks,
  upsertDocumentChunks,
  type RetrievedChunk,
} from '../services/vectorStoreService.js'

function buildDocumentAccessFilter(user: NonNullable<Express.Request['user']>) {
  return user.role === 'admin' ? {} : { uploadedBy: user._id }
}

function toExtension(filename: string): DocumentExtension {
  const ext = path.extname(filename).toLowerCase().replace('.', '')
  if (ext === 'pdf' || ext === 'docx' || ext === 'txt') {
    return ext
  }
  const error = new Error(
    'Unsupported document type. Only PDF, DOCX, and TXT files are allowed.'
  )
  Object.assign(error, { status: 415 })
  throw error
}

function buildExcerpt(content: string, maxLength = 240): string {
  const compact = content.replace(/\s+/g, ' ').trim()
  if (compact.length <= maxLength) {
    return compact
  }
  return `${compact.slice(0, maxLength - 3).trimEnd()}...`
}

// LIST ACCESSIBLE DOCUMENTS
export const listDocuments: RequestHandler = async (req, res) => {
  const currentUser = req.user
  if (!currentUser) {
    res.status(401).json({
      success: false,
      message: 'Authentication required',
    })
    return
  }

  const documents = await WorkspaceDocument.find(
    buildDocumentAccessFilter(currentUser)
  )
    .sort({ createdAt: -1 })
    .lean()

  res.status(200).json({
    success: true,
    count: documents.length,
    vectorStore: getActiveVectorStore(),
    data: documents,
  })
}

// UPLOAD, PARSE, EMBED & INDEX A DOCUMENT
export const uploadDocumentFile: RequestHandler = async (req, res) => {
  const currentUser = req.user
  if (!currentUser) {
    res.status(401).json({
      success: false,
      message: 'Authentication required',
    })
    return
  }

  if (!req.file) {
    res.status(400).json({
      success: false,
      message: 'Please select a PDF, DOCX, or TXT document to upload',
    })
    return
  }

  try {
    const fileExtension = toExtension(req.file.originalname)
    const extractedText = await extractTextFromDocument(
      req.file.buffer,
      fileExtension
    )
    const chunks = chunkDocumentText(extractedText)

    if (chunks.length === 0) {
      res.status(400).json({
        success: false,
        message: 'Document contains no indexable text content.',
      })
      return
    }

    const embeddingResult = await generateEmbeddings(
      chunks.map((chunk) => chunk.content)
    )

    const activeStore = getActiveVectorStore()

    const doc = await WorkspaceDocument.create({
      originalName: req.file.originalname,
      mimeType: req.file.mimetype,
      fileExtension,
      bytes: req.file.size,
      chunkCount: chunks.length,
      characterCount: extractedText.length,
      vectorStore: activeStore,
      embeddingModel: embeddingResult.model,
      embeddingDimensions: embeddingResult.dimensions,
      uploadedBy: currentUser._id,
      uploadedByName: currentUser.name,
    })

    try {
      await upsertDocumentChunks(
        chunks.map((chunk, idx) => {
          const embedding = embeddingResult.embeddings[idx]
          if (!embedding) {
            throw new Error(`Missing embedding for chunk ${idx}`)
          }

          return {
            documentId: doc._id,
            uploadedBy: currentUser._id,
            documentName: doc.originalName,
            chunkIndex: chunk.chunkIndex,
            content: chunk.content,
            embedding,
            embeddingModel: embeddingResult.model,
            embeddingDimensions: embeddingResult.dimensions,
            tokenEstimate: chunk.tokenEstimate,
          }
        })
      )
    } catch (vectorError) {
      await WorkspaceDocument.deleteOne({ _id: doc._id }).catch((cleanupErr) => {
        console.error('Document rollback cleanup failed:', cleanupErr)
      })
      throw vectorError
    }

    res.status(201).json({
      success: true,
      message: 'Document uploaded and indexed successfully',
      data: doc,
    })
  } catch (error) {
    if (error instanceof OpenRouterError) {
      res.status(error.statusCode).json({
        success: false,
        message: error.message,
      })
      return
    }

    throw error
  }
}

// DELETE DOCUMENT AND ITS VECTORS
export const deleteDocument: RequestHandler = async (req, res) => {
  const currentUser = req.user
  const documentId = req.params.id

  if (!currentUser) {
    res.status(401).json({
      success: false,
      message: 'Authentication required',
    })
    return
  }

  if (!mongoose.isValidObjectId(documentId)) {
    res.status(400).json({
      success: false,
      message: 'Invalid document ID',
    })
    return
  }

  const doc = await WorkspaceDocument.findOne({
    _id: documentId,
    ...buildDocumentAccessFilter(currentUser),
  })

  if (!doc) {
    res.status(404).json({
      success: false,
      message: 'Document not found',
    })
    return
  }

  await deleteDocumentVectors(doc._id.toString(), doc.vectorStore)
  await WorkspaceDocument.deleteOne({ _id: doc._id })

  res.status(200).json({
    success: true,
    message: 'Document and its vector embeddings deleted successfully',
  })
}

// GET DOCUMENT Q&A CHAT HISTORY
export const getDocumentChatHistory: RequestHandler = async (req, res) => {
  const currentUser = req.user
  if (!currentUser) {
    res.status(401).json({
      success: false,
      message: 'Authentication required',
    })
    return
  }

  const messages = await DocumentQaMessage.find({ userId: currentUser._id })
    .sort({ createdAt: 1 })
    .limit(100)
    .lean()

  res.status(200).json({
    success: true,
    count: messages.length,
    data: messages,
  })
}

// CLEAR DOCUMENT Q&A CHAT HISTORY
export const clearDocumentChatHistory: RequestHandler = async (req, res) => {
  const currentUser = req.user
  if (!currentUser) {
    res.status(401).json({
      success: false,
      message: 'Authentication required',
    })
    return
  }

  await DocumentQaMessage.deleteMany({ userId: currentUser._id })

  res.status(200).json({
    success: true,
    message: 'Document Q&A chat history cleared',
  })
}

// ASK A QUESTION ON ATTACHED DOCUMENTS USING RAG
export const askDocumentQuestion: RequestHandler = async (req, res) => {
  const currentUser = req.user
  if (!currentUser) {
    res.status(401).json({
      success: false,
      message: 'Authentication required',
    })
    return
  }

  const { question, documentIds } = req.body as AskDocumentQuestionInput

  try {
    const accessFilter = buildDocumentAccessFilter(currentUser)
    const documentQuery =
      documentIds && documentIds.length > 0
        ? {
            ...accessFilter,
            _id: {
              $in: documentIds.map((id) => new mongoose.Types.ObjectId(id)),
            },
          }
        : accessFilter

    const targetDocs = await WorkspaceDocument.find(documentQuery)
      .select('_id originalName vectorStore embeddingModel')
      .lean()

    if (targetDocs.length === 0) {
      res.status(documentIds && documentIds.length > 0 ? 404 : 400).json({
        success: false,
        message:
          documentIds && documentIds.length > 0
            ? 'Selected documents were not found or are not accessible.'
            : 'Please upload at least one PDF, DOCX, or TXT document before asking questions.',
      })
      return
    }

    // Group documents by embeddingModel + vectorStore so query vectors match indexed dimensions
    const groups = new Map<
      string,
      {
        embeddingModel: string
        vectorStore: 'mongodb' | 'pinecone'
        docIds: Types.ObjectId[]
      }
    >()

    for (const doc of targetDocs) {
      const key = `${doc.vectorStore}::${doc.embeddingModel}`
      const existing = groups.get(key)
      if (existing) {
        existing.docIds.push(doc._id as Types.ObjectId)
      } else {
        groups.set(key, {
          embeddingModel: doc.embeddingModel,
          vectorStore: doc.vectorStore,
          docIds: [doc._id as Types.ObjectId],
        })
      }
    }

    const retrievedPool: RetrievedChunk[] = []
    let activeStoreUsed: 'mongodb' | 'pinecone' = getActiveVectorStore()

    for (const group of groups.values()) {
      const queryEmbeddingResult = await generateEmbeddings(
        [question],
        group.embeddingModel
      )
      const queryVector = queryEmbeddingResult.embeddings[0]
      if (!queryVector) {
        throw new Error('Failed to generate query embedding vector.')
      }

      const searchResult = await searchSimilarChunks(
        {
          documentIds: group.docIds,
          queryEmbedding: queryVector,
          embeddingModel: group.embeddingModel,
          topK: 5,
        },
        group.vectorStore
      )

      activeStoreUsed = searchResult.vectorStore
      retrievedPool.push(...searchResult.chunks)
    }

    retrievedPool.sort((a, b) => b.score - a.score)
    const topChunks = retrievedPool.slice(0, 5)

    if (topChunks.length === 0) {
      res.status(404).json({
        success: false,
        message:
          'No indexed content chunks were found for the selected documents.',
      })
      return
    }

    const recentHistoryDocs = await DocumentQaMessage.find({
      userId: currentUser._id,
    })
      .sort({ createdAt: -1 })
      .limit(6)
      .select('role content')
      .lean()

    const chatHistory = [...recentHistoryDocs].reverse().map((turn) => ({
      role: turn.role,
      content: turn.content,
    }))

    const answer = await answerDocumentQuestionWithAI({
      question,
      chunks: topChunks,
      chatHistory,
    })

    const sources = topChunks.map((chunk) => ({
      documentId: chunk.documentId,
      documentName: chunk.documentName,
      chunkIndex: chunk.chunkIndex,
      excerpt: buildExcerpt(chunk.content),
      score: Number(chunk.score.toFixed(4)),
    }))

    const targetObjectIds = targetDocs.map((doc) => doc._id)

    const [userMessage, assistantMessage] = await DocumentQaMessage.insertMany([
      {
        userId: currentUser._id,
        role: 'user',
        content: question,
        documentIds: targetObjectIds,
        sources: [],
      },
      {
        userId: currentUser._id,
        role: 'assistant',
        content: answer,
        documentIds: targetObjectIds,
        sources,
        model: env.OPENROUTER_MODEL,
        vectorStore: activeStoreUsed,
      },
    ])

    res.status(200).json({
      success: true,
      message: 'Answer generated successfully',
      data: {
        userMessage,
        assistantMessage,
        answer,
        sources,
        vectorStore: activeStoreUsed,
        model: env.OPENROUTER_MODEL,
      },
    })
  } catch (error) {
    if (error instanceof OpenRouterError) {
      res.status(error.statusCode).json({
        success: false,
        message: error.message,
      })
      return
    }

    throw error
  }
}
