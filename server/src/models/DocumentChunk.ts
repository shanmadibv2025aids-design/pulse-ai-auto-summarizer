import { Schema, model, Types } from 'mongoose'

export interface IDocumentChunk {
  documentId: Types.ObjectId
  uploadedBy: Types.ObjectId
  documentName: string
  chunkIndex: number
  content: string
  embedding: number[]
  embeddingModel: string
  embeddingDimensions: number
  tokenEstimate: number
  createdAt?: Date
  updatedAt?: Date
}

const documentChunkSchema = new Schema<IDocumentChunk>(
  {
    documentId: {
      type: Schema.Types.ObjectId,
      ref: 'WorkspaceDocument',
      required: true,
      index: true,
    },
    uploadedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    documentName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 255,
    },
    chunkIndex: {
      type: Number,
      required: true,
      min: 0,
    },
    content: {
      type: String,
      required: true,
      trim: true,
    },
    embedding: {
      type: [Number],
      default: [],
    },
    embeddingModel: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    embeddingDimensions: {
      type: Number,
      required: true,
      min: 1,
    },
    tokenEstimate: {
      type: Number,
      required: true,
      min: 1,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
)

documentChunkSchema.index({ documentId: 1, chunkIndex: 1 }, { unique: true })
documentChunkSchema.index({ uploadedBy: 1, documentId: 1 })

export const DocumentChunk = model<IDocumentChunk>(
  'DocumentChunk',
  documentChunkSchema
)
