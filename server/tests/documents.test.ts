import mongoose from 'mongoose'
import request from 'supertest'

import { createMongooseQueryMock } from './helpers/mockMongooseQuery'

function createChainableQueryMock<T>(result: T) {
  const query = createMongooseQueryMock(result) as ReturnType<
    typeof createMongooseQueryMock<T>
  > & {
    limit: jest.Mock
  }
  query.limit = jest.fn().mockReturnValue(query)
  return query
}

jest.mock('../src/models/User.js', () => ({
  User: {
    findById: jest.fn(),
  },
}))

jest.mock('../src/models/WorkspaceDocument.js', () => ({
  WorkspaceDocument: {
    find: jest.fn(),
    findOne: jest.fn(),
    create: jest.fn(),
    deleteOne: jest.fn(),
  },
}))

jest.mock('../src/models/DocumentChunk.js', () => ({
  DocumentChunk: {
    collection: { name: 'documentchunks' },
    insertMany: jest.fn(),
    aggregate: jest.fn(),
    find: jest.fn(),
    deleteMany: jest.fn(),
  },
}))

jest.mock('../src/models/DocumentQaMessage.js', () => ({
  DocumentQaMessage: {
    find: jest.fn(),
    insertMany: jest.fn(),
    deleteMany: jest.fn(),
  },
}))

jest.mock('file-type', () => ({
  fileTypeFromBuffer: jest.fn(),
}))
jest.mock('pdf-parse', () => jest.fn())
jest.mock('mammoth', () => ({
  extractRawText: jest.fn(),
}))

import app from '../src/app.js'
import { User } from '../src/models/User.js'
import { WorkspaceDocument } from '../src/models/WorkspaceDocument.js'
import { DocumentChunk } from '../src/models/DocumentChunk.js'
import { DocumentQaMessage } from '../src/models/DocumentQaMessage.js'
import { generateToken, getAuthCookieName } from '../src/services/authService.js'
import { fileTypeFromBuffer } from 'file-type'
import pdfParse from 'pdf-parse'
import mammoth from 'mammoth'

const mockedUser = User as unknown as { findById: jest.Mock }
const mockedWorkspaceDocument = WorkspaceDocument as unknown as {
  find: jest.Mock
  findOne: jest.Mock
  create: jest.Mock
  deleteOne: jest.Mock
}
const mockedDocumentChunk = DocumentChunk as unknown as {
  insertMany: jest.Mock
  aggregate: jest.Mock
  find: jest.Mock
  deleteMany: jest.Mock
}
const mockedDocumentQaMessage = DocumentQaMessage as unknown as {
  find: jest.Mock
  insertMany: jest.Mock
  deleteMany: jest.Mock
}

const mockedFileType = fileTypeFromBuffer as jest.Mock
const mockedPdfParse = pdfParse as unknown as jest.Mock
const mockedMammoth = mammoth as unknown as { extractRawText: jest.Mock }

describe('Document RAG Q&A Routes (/api/documents)', () => {
  const memberId = new mongoose.Types.ObjectId()
  const adminId = new mongoose.Types.ObjectId()

  const memberUser = {
    _id: memberId,
    name: 'Member One',
    email: 'member@example.com',
    role: 'member' as const,
    isActive: true,
  }

  const adminUser = {
    _id: adminId,
    name: 'Admin One',
    email: 'admin@example.com',
    role: 'admin' as const,
    isActive: true,
  }

  const memberCookie = `${getAuthCookieName()}=${generateToken(memberId.toString())}`
  const adminCookie = `${getAuthCookieName()}=${generateToken(adminId.toString())}`

  const originalFetch = global.fetch

  beforeEach(() => {
    jest.clearAllMocks()
    mockedFileType.mockResolvedValue(undefined)
  })

  afterAll(() => {
    global.fetch = originalFetch
  })

  describe('Authentication guards', () => {
    it('rejects unauthenticated requests to all document endpoints with 401', async () => {
      const docId = new mongoose.Types.ObjectId().toString()

      const [listRes, uploadRes, askRes, chatRes, deleteRes] = await Promise.all([
        request(app).get('/api/documents'),
        request(app)
          .post('/api/documents/upload')
          .attach('file', Buffer.from('Sample text'), 'notes.txt'),
        request(app)
          .post('/api/documents/ask')
          .send({ question: 'What is in the document?' }),
        request(app).get('/api/documents/chat'),
        request(app).delete(`/api/documents/${docId}`),
      ])

      expect(listRes.status).toBe(401)
      expect(uploadRes.status).toBe(401)
      expect(askRes.status).toBe(401)
      expect(chatRes.status).toBe(401)
      expect(deleteRes.status).toBe(401)
    })
  })

  describe('GET /api/documents', () => {
    it('scopes document listing to uploadedBy for members and returns all for admins', async () => {
      const doc = {
        _id: new mongoose.Types.ObjectId(),
        originalName: 'roadmap.txt',
        fileExtension: 'txt',
        bytes: 120,
        chunkCount: 1,
        vectorStore: 'mongodb',
        uploadedBy: memberId,
      }

      mockedUser.findById.mockReturnValue(createMongooseQueryMock(memberUser))
      mockedWorkspaceDocument.find.mockReturnValue(createMongooseQueryMock([doc]))

      const memberRes = await request(app)
        .get('/api/documents')
        .set('Cookie', memberCookie)

      expect(memberRes.status).toBe(200)
      expect(memberRes.body.success).toBe(true)
      expect(memberRes.body.vectorStore).toBe('mongodb')
      expect(memberRes.body.data).toHaveLength(1)
      expect(mockedWorkspaceDocument.find).toHaveBeenCalledWith({
        uploadedBy: memberId,
      })

      mockedUser.findById.mockReturnValue(createMongooseQueryMock(adminUser))
      mockedWorkspaceDocument.find.mockReturnValue(createMongooseQueryMock([doc]))

      const adminRes = await request(app)
        .get('/api/documents')
        .set('Cookie', adminCookie)

      expect(adminRes.status).toBe(200)
      expect(mockedWorkspaceDocument.find).toHaveBeenCalledWith({})
    })
  })

  describe('POST /api/documents/upload', () => {
    it('rejects unsupported file types with 415', async () => {
      mockedUser.findById.mockReturnValue(createMongooseQueryMock(memberUser))

      const res = await request(app)
        .post('/api/documents/upload')
        .set('Cookie', memberCookie)
        .attach('file', Buffer.from('not allowed'), {
          filename: 'script.js',
          contentType: 'application/javascript',
        })

      expect(res.status).toBe(415)
      expect(res.body.success).toBe(false)
    })

    it('rejects spoofed PDF files failing magic-byte signature validation', async () => {
      mockedUser.findById.mockReturnValue(createMongooseQueryMock(memberUser))
      mockedFileType.mockResolvedValue(undefined)

      const res = await request(app)
        .post('/api/documents/upload')
        .set('Cookie', memberCookie)
        .attach('file', Buffer.from('plain text pretending to be pdf'), {
          filename: 'fake.pdf',
          contentType: 'application/pdf',
        })

      expect(res.status).toBe(415)
      expect(res.body.message).toMatch(/Invalid PDF/i)
    })

    it('parses, chunks, embeds, and indexes a TXT document', async () => {
      mockedUser.findById.mockReturnValue(createMongooseQueryMock(memberUser))
      mockedFileType.mockResolvedValue(undefined)

      // Simulate OpenRouter embeddings response
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          data: [{ index: 0, embedding: [0.1, 0.2, 0.3, 0.4] }],
        }),
      }) as unknown as typeof fetch

      const createdDocId = new mongoose.Types.ObjectId()
      mockedWorkspaceDocument.create.mockResolvedValue({
        _id: createdDocId,
        originalName: 'policy.txt',
        mimeType: 'text/plain',
        fileExtension: 'txt',
        bytes: 72,
        chunkCount: 1,
        characterCount: 72,
        vectorStore: 'mongodb',
        embeddingModel: 'nvidia/nemotron-3.5-embed-1b:free',
        embeddingDimensions: 4,
        uploadedBy: memberId,
        uploadedByName: memberUser.name,
      })
      mockedDocumentChunk.insertMany.mockResolvedValue([])

      const res = await request(app)
        .post('/api/documents/upload')
        .set('Cookie', memberCookie)
        .attach(
          'file',
          Buffer.from('PulseWorks AI Security Policy: All tokens must remain in HttpOnly cookies.'),
          { filename: 'policy.txt', contentType: 'text/plain' }
        )

      expect(res.status).toBe(201)
      expect(res.body.success).toBe(true)
      expect(res.body.data.originalName).toBe('policy.txt')
      expect(mockedDocumentChunk.insertMany).toHaveBeenCalledTimes(1)
    })

    it('parses and indexes genuine PDF and DOCX documents', async () => {
      mockedUser.findById.mockReturnValue(createMongooseQueryMock(memberUser))

      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          data: [{ index: 0, embedding: [0.5, 0.5, 0.5] }],
        }),
      }) as unknown as typeof fetch

      mockedFileType.mockResolvedValueOnce({
        ext: 'pdf',
        mime: 'application/pdf',
      })
      mockedPdfParse.mockResolvedValueOnce({
        text: 'Quarterly Engineering Report: Deployment target is December 2026.',
      })
      mockedWorkspaceDocument.create.mockResolvedValueOnce({
        _id: new mongoose.Types.ObjectId(),
        originalName: 'report.pdf',
        fileExtension: 'pdf',
        chunkCount: 1,
        vectorStore: 'mongodb',
      })
      mockedDocumentChunk.insertMany.mockResolvedValue([])

      const pdfRes = await request(app)
        .post('/api/documents/upload')
        .set('Cookie', memberCookie)
        .attach('file', Buffer.from('%PDF-1.4 mock content'), {
          filename: 'report.pdf',
          contentType: 'application/pdf',
        })

      expect(pdfRes.status).toBe(201)
      expect(mockedPdfParse).toHaveBeenCalledTimes(1)

      mockedFileType.mockResolvedValueOnce({
        ext: 'docx',
        mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      })
      mockedMammoth.extractRawText.mockResolvedValueOnce({
        value: 'Project Charter: Build RAG document Q&A with MongoDB Atlas Vector Search.',
      })
      mockedWorkspaceDocument.create.mockResolvedValueOnce({
        _id: new mongoose.Types.ObjectId(),
        originalName: 'charter.docx',
        fileExtension: 'docx',
        chunkCount: 1,
        vectorStore: 'mongodb',
      })

      const docxRes = await request(app)
        .post('/api/documents/upload')
        .set('Cookie', memberCookie)
        .attach(
          'file',
          Buffer.from('PK\x03\x04...word/document.xml...'),
          {
            filename: 'charter.docx',
            contentType:
              'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          }
        )

      expect(docxRes.status).toBe(201)
      expect(mockedMammoth.extractRawText).toHaveBeenCalledTimes(1)
    })
  })

  describe('POST /api/documents/ask', () => {
    it('validates question payload', async () => {
      mockedUser.findById.mockReturnValue(createMongooseQueryMock(memberUser))

      const res = await request(app)
        .post('/api/documents/ask')
        .set('Cookie', memberCookie)
        .send({ question: 'a' })

      expect(res.status).toBe(400)
      expect(res.body.success).toBe(false)
    })

    it('returns 400 when user has no uploaded documents', async () => {
      mockedUser.findById.mockReturnValue(createMongooseQueryMock(memberUser))
      mockedWorkspaceDocument.find.mockReturnValue(createMongooseQueryMock([]))

      const res = await request(app)
        .post('/api/documents/ask')
        .set('Cookie', memberCookie)
        .send({ question: 'What is the deadline?' })

      expect(res.status).toBe(400)
      expect(res.body.message).toMatch(/upload at least one/i)
    })

    it('retrieves relevant vector chunks and generates a grounded AI answer with citations', async () => {
      const docId = new mongoose.Types.ObjectId()

      mockedUser.findById.mockReturnValue(createMongooseQueryMock(memberUser))
      mockedWorkspaceDocument.find.mockReturnValue(
        createMongooseQueryMock([
          {
            _id: docId,
            originalName: 'launch-plan.txt',
            vectorStore: 'mongodb',
            embeddingModel: 'local-ngram-v1',
          },
        ])
      )

      // Simulate Atlas $vectorSearch returning top matching chunk
      mockedDocumentChunk.aggregate.mockResolvedValue([
        {
          documentId: docId,
          documentName: 'launch-plan.txt',
          chunkIndex: 0,
          content: 'The production launch deadline for PulseWorks AI is December 20, 2026.',
          score: 0.94,
        },
      ])

      mockedDocumentQaMessage.find.mockReturnValue(createChainableQueryMock([]))
      mockedDocumentQaMessage.insertMany.mockResolvedValue([
        {
          _id: new mongoose.Types.ObjectId(),
          role: 'user',
          content: 'When is the production launch deadline?',
          documentIds: [docId],
          sources: [],
          createdAt: new Date().toISOString(),
        },
        {
          _id: new mongoose.Types.ObjectId(),
          role: 'assistant',
          content:
            'According to launch-plan.txt, the production launch deadline for PulseWorks AI is December 20, 2026.',
          documentIds: [docId],
          sources: [
            {
              documentId: docId.toString(),
              documentName: 'launch-plan.txt',
              chunkIndex: 0,
              excerpt:
                'The production launch deadline for PulseWorks AI is December 20, 2026.',
              score: 0.94,
            },
          ],
          vectorStore: 'mongodb',
          createdAt: new Date().toISOString(),
        },
      ])

      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          choices: [
            {
              message: {
                content:
                  'According to launch-plan.txt, the production launch deadline for PulseWorks AI is December 20, 2026.',
              },
            },
          ],
        }),
      }) as unknown as typeof fetch

      const res = await request(app)
        .post('/api/documents/ask')
        .set('Cookie', memberCookie)
        .send({ question: 'When is the production launch deadline?' })

      expect(res.status).toBe(200)
      expect(res.body.success).toBe(true)
      expect(res.body.data.answer).toContain('December 20, 2026')
      expect(res.body.data.sources).toHaveLength(1)
      expect(res.body.data.sources[0].documentName).toBe('launch-plan.txt')
      expect(res.body.data.vectorStore).toBe('mongodb')
    })
  })

  describe('DELETE /api/documents/:id', () => {
    it('returns 400 on invalid document ID and 404 when document is not found', async () => {
      mockedUser.findById.mockReturnValue(createMongooseQueryMock(memberUser))

      const invalidRes = await request(app)
        .delete('/api/documents/not-a-valid-id')
        .set('Cookie', memberCookie)

      expect(invalidRes.status).toBe(400)

      mockedWorkspaceDocument.findOne.mockResolvedValue(null)
      const missingRes = await request(app)
        .delete(`/api/documents/${new mongoose.Types.ObjectId().toString()}`)
        .set('Cookie', memberCookie)

      expect(missingRes.status).toBe(404)
    })

    it('deletes the document and its vector chunks when owned by the user', async () => {
      const docId = new mongoose.Types.ObjectId()

      mockedUser.findById.mockReturnValue(createMongooseQueryMock(memberUser))
      mockedWorkspaceDocument.findOne.mockResolvedValue({
        _id: docId,
        vectorStore: 'mongodb',
      })
      mockedDocumentChunk.deleteMany.mockResolvedValue({ deletedCount: 3 })
      mockedWorkspaceDocument.deleteOne.mockResolvedValue({ deletedCount: 1 })

      const res = await request(app)
        .delete(`/api/documents/${docId.toString()}`)
        .set('Cookie', memberCookie)

      expect(res.status).toBe(200)
      expect(res.body.success).toBe(true)
      expect(mockedDocumentChunk.deleteMany).toHaveBeenCalledWith({
        documentId: docId,
      })
      expect(mockedWorkspaceDocument.deleteOne).toHaveBeenCalledWith({
        _id: docId,
      })
    })
  })
})
