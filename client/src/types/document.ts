export type DocumentExtension = 'pdf' | 'docx' | 'txt'
export type VectorStoreProvider = 'mongodb' | 'pinecone'

export interface WorkspaceDocument {
  _id: string
  originalName: string
  mimeType: string
  fileExtension: DocumentExtension
  bytes: number
  chunkCount: number
  characterCount: number
  vectorStore: VectorStoreProvider
  embeddingModel: string
  embeddingDimensions: number
  uploadedBy: string
  uploadedByName: string
  createdAt: string
  updatedAt: string
}

export interface DocumentSourceCitation {
  documentId: string
  documentName: string
  chunkIndex: number
  excerpt: string
  score: number
}

export interface DocumentQaMessage {
  _id: string
  role: 'user' | 'assistant'
  content: string
  documentIds: string[]
  sources: DocumentSourceCitation[]
  model?: string
  vectorStore?: VectorStoreProvider
  createdAt: string
}
