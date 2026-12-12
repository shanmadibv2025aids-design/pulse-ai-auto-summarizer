import type {
  DocumentQaMessage,
  VectorStoreProvider,
  WorkspaceDocument,
} from '../types/document'

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api'

interface ApiResponse<T> {
  success: boolean
  message?: string
  vectorStore?: VectorStoreProvider
  data: T
}

export interface DocumentListResult {
  documents: WorkspaceDocument[]
  vectorStore: VectorStoreProvider
}

export interface AskDocumentQuestionResult {
  userMessage: DocumentQaMessage
  assistantMessage: DocumentQaMessage
  vectorStore: VectorStoreProvider
  model: string
}

async function parseJsonResponse<T>(
  response: Response,
  fallbackMessage: string
): Promise<ApiResponse<T>> {
  let result: ApiResponse<T>
  try {
    result = (await response.json()) as ApiResponse<T>
  } catch {
    throw new Error(fallbackMessage)
  }

  if (!response.ok || !result.success) {
    throw new Error(result.message || fallbackMessage)
  }

  return result
}

export async function fetchDocuments(): Promise<DocumentListResult> {
  const response = await fetch(`${API_BASE_URL}/documents`, {
    method: 'GET',
    credentials: 'include',
    headers: { Accept: 'application/json' },
  })

  const result = await parseJsonResponse<WorkspaceDocument[]>(
    response,
    'Unable to load uploaded documents.'
  )

  return {
    documents: result.data,
    vectorStore: result.vectorStore ?? 'mongodb',
  }
}

export async function uploadDocument(file: File): Promise<WorkspaceDocument> {
  const formData = new FormData()
  formData.append('file', file)

  const response = await fetch(`${API_BASE_URL}/documents/upload`, {
    method: 'POST',
    credentials: 'include',
    body: formData,
  })

  const result = await parseJsonResponse<WorkspaceDocument>(
    response,
    'Document upload failed.'
  )

  return result.data
}

export async function deleteDocument(documentId: string): Promise<void> {
  const response = await fetch(`${API_BASE_URL}/documents/${documentId}`, {
    method: 'DELETE',
    credentials: 'include',
    headers: { Accept: 'application/json' },
  })

  await parseJsonResponse<unknown>(response, 'Unable to delete document.')
}

export async function fetchDocumentChatHistory(): Promise<DocumentQaMessage[]> {
  const response = await fetch(`${API_BASE_URL}/documents/chat`, {
    method: 'GET',
    credentials: 'include',
    headers: { Accept: 'application/json' },
  })

  const result = await parseJsonResponse<DocumentQaMessage[]>(
    response,
    'Unable to load document chat history.'
  )

  return result.data
}

export async function clearDocumentChatHistory(): Promise<void> {
  const response = await fetch(`${API_BASE_URL}/documents/chat`, {
    method: 'DELETE',
    credentials: 'include',
    headers: { Accept: 'application/json' },
  })

  await parseJsonResponse<unknown>(
    response,
    'Unable to clear document chat history.'
  )
}

export async function askDocumentQuestion(
  question: string,
  documentIds?: string[]
): Promise<AskDocumentQuestionResult> {
  const payload: { question: string; documentIds?: string[] } = { question }
  if (documentIds && documentIds.length > 0) {
    payload.documentIds = documentIds
  }

  const response = await fetch(`${API_BASE_URL}/documents/ask`, {
    method: 'POST',
    credentials: 'include',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  })

  const result = await parseJsonResponse<AskDocumentQuestionResult>(
    response,
    'Unable to generate an answer from the attached documents.'
  )

  return result.data
}
