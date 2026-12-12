import { Schema, model, Types } from 'mongoose'

export type DocumentExtension = 'pdf' | 'docx' | 'txt'
export type VectorStoreProvider = 'mongodb' | 'pinecone'

export interface IWorkspaceDocument {
  originalName: string
  mimeType: string
  fileExtension: DocumentExtension
  bytes: number
  chunkCount: number
  characterCount: number
  vectorStore: VectorStoreProvider
  embeddingModel: string
  embeddingDimensions: number
  uploadedBy: Types.ObjectId
  uploadedByName: string
  createdAt?: Date
  updatedAt?: Date
}

const workspaceDocumentSchema = new Schema<IWorkspaceDocument>(
  {
    originalName: {
      type: String,
      required: [true, 'Document name is required'],
      trim: true,
      maxlength: 255,
    },
    mimeType: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    fileExtension: {
      type: String,
      enum: ['pdf', 'docx', 'txt'],
      required: true,
    },
    bytes: {
      type: Number,
      required: true,
      min: 1,
      max: 10 * 1024 * 1024,
    },
    chunkCount: {
      type: Number,
      required: true,
      min: 1,
    },
    characterCount: {
      type: Number,
      required: true,
      min: 1,
    },
    vectorStore: {
      type: String,
      enum: ['mongodb', 'pinecone'],
      required: true,
      default: 'mongodb',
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
    uploadedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    uploadedByName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
)

workspaceDocumentSchema.index({ uploadedBy: 1, createdAt: -1 })

export const WorkspaceDocument = model<IWorkspaceDocument>(
  'WorkspaceDocument',
  workspaceDocumentSchema
)
