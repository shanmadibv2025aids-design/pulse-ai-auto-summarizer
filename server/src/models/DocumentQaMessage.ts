import { Schema, model, Types } from 'mongoose'

export interface IDocumentSourceCitation {
  documentId: string
  documentName: string
  chunkIndex: number
  excerpt: string
  score: number
}

export interface IDocumentQaMessage {
  userId: Types.ObjectId
  role: 'user' | 'assistant'
  content: string
  documentIds: Types.ObjectId[]
  sources: IDocumentSourceCitation[]
  model?: string
  vectorStore?: 'mongodb' | 'pinecone'
  createdAt?: Date
  updatedAt?: Date
}

const sourceCitationSchema = new Schema<IDocumentSourceCitation>(
  {
    documentId: {
      type: String,
      required: true,
    },
    documentName: {
      type: String,
      required: true,
      maxlength: 255,
    },
    chunkIndex: {
      type: Number,
      required: true,
      min: 0,
    },
    excerpt: {
      type: String,
      required: true,
      maxlength: 500,
    },
    score: {
      type: Number,
      required: true,
    },
  },
  { _id: false }
)

const documentQaMessageSchema = new Schema<IDocumentQaMessage>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    role: {
      type: String,
      enum: ['user', 'assistant'],
      required: true,
    },
    content: {
      type: String,
      required: true,
      trim: true,
      maxlength: 8000,
    },
    documentIds: {
      type: [Schema.Types.ObjectId],
      ref: 'WorkspaceDocument',
      default: [],
    },
    sources: {
      type: [sourceCitationSchema],
      default: [],
    },
    model: {
      type: String,
      trim: true,
      maxlength: 120,
    },
    vectorStore: {
      type: String,
      enum: ['mongodb', 'pinecone'],
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
)

documentQaMessageSchema.index({ userId: 1, createdAt: 1 })

export const DocumentQaMessage = model<IDocumentQaMessage>(
  'DocumentQaMessage',
  documentQaMessageSchema
)
