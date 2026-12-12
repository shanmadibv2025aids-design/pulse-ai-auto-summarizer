import { useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent } from 'react'
import {
  AlertCircle,
  CheckCircle2,
  Database,
  FileText,
  Loader2,
  Trash2,
  UploadCloud,
} from 'lucide-react'

import DocumentChat from '../components/DocumentChat'
import {
  askDocumentQuestion,
  clearDocumentChatHistory,
  deleteDocument,
  fetchDocumentChatHistory,
  fetchDocuments,
  uploadDocument,
} from '../services/documentApi'
import type {
  DocumentExtension,
  DocumentQaMessage,
  VectorStoreProvider,
  WorkspaceDocument,
} from '../types/document'
import { formatRelativeTime } from '../utils/formatRelativeTime'

const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024
const ALLOWED_EXTENSIONS = ['.pdf', '.docx', '.txt']

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

const extensionBadgeStyles: Record<DocumentExtension, string> = {
  pdf: 'bg-red-50 text-red-700 border-red-200',
  docx: 'bg-blue-50 text-blue-700 border-blue-200',
  txt: 'bg-emerald-50 text-emerald-700 border-emerald-200',
}

function Documents() {
  const [documents, setDocuments] = useState<WorkspaceDocument[]>([])
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([])
  const [vectorStore, setVectorStore] = useState<VectorStoreProvider>('mongodb')
  const [isLoadingDocs, setIsLoadingDocs] = useState(true)

  const [isUploading, setIsUploading] = useState(false)
  const [isDragging, setIsDragging] = useState(false)
  const [uploadError, setUploadError] = useState('')
  const [uploadSuccess, setUploadSuccess] = useState('')
  const [deletingDocId, setDeletingDocId] = useState<string | null>(null)

  const [messages, setMessages] = useState<DocumentQaMessage[]>([])
  const [isLoadingHistory, setIsLoadingHistory] = useState(true)
  const [isAsking, setIsAsking] = useState(false)
  const [chatError, setChatError] = useState('')

  const fileInputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    let cancelled = false

    const loadInitialData = async () => {
      try {
        setIsLoadingDocs(true)
        setIsLoadingHistory(true)

        const [docResult, history] = await Promise.all([
          fetchDocuments(),
          fetchDocumentChatHistory(),
        ])

        if (!cancelled) {
          setDocuments(docResult.documents)
          setVectorStore(docResult.vectorStore)
          setMessages(history)
        }
      } catch (error) {
        if (!cancelled) {
          setUploadError(
            error instanceof Error
              ? error.message
              : 'Unable to load documents from the server.'
          )
        }
      } finally {
        if (!cancelled) {
          setIsLoadingDocs(false)
          setIsLoadingHistory(false)
        }
      }
    }

    void loadInitialData()

    return () => {
      cancelled = true
    }
  }, [])

  const totalChunks = useMemo(
    () => documents.reduce((sum, doc) => sum + doc.chunkCount, 0),
    [documents]
  )

  const processUploadFile = async (file: File) => {
    const lowerName = file.name.toLowerCase()
    const hasAllowedExt = ALLOWED_EXTENSIONS.some((ext) =>
      lowerName.endsWith(ext)
    )

    if (!hasAllowedExt) {
      setUploadError('Only PDF, DOCX, and TXT files are supported.')
      setUploadSuccess('')
      return
    }

    if (file.size > MAX_DOCUMENT_BYTES) {
      setUploadError('Document size must not exceed 10 MB.')
      setUploadSuccess('')
      return
    }

    if (file.size === 0) {
      setUploadError('Selected file is empty.')
      setUploadSuccess('')
      return
    }

    try {
      setIsUploading(true)
      setUploadError('')
      setUploadSuccess('')

      const created = await uploadDocument(file)
      setDocuments((prev) => [created, ...prev])
      setVectorStore(created.vectorStore)
      setUploadSuccess(
        `"${created.originalName}" indexed (${created.chunkCount} chunks).`
      )
    } catch (error) {
      setUploadError(
        error instanceof Error
          ? error.message
          : 'Unable to upload and index document.'
      )
    } finally {
      setIsUploading(false)
      if (fileInputRef.current) {
        fileInputRef.current.value = ''
      }
    }
  }

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (file) {
      void processUploadFile(file)
    }
  }

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    setIsDragging(false)
    if (isUploading) return

    const file = event.dataTransfer.files?.[0]
    if (file) {
      void processUploadFile(file)
    }
  }

  const handleToggleSelectDoc = (docId: string) => {
    setSelectedDocIds((prev) =>
      prev.includes(docId)
        ? prev.filter((id) => id !== docId)
        : [...prev, docId]
    )
  }

  const handleDeleteDocument = async (docId: string) => {
    if (deletingDocId !== null) return

    try {
      setDeletingDocId(docId)
      setUploadError('')
      setUploadSuccess('')

      await deleteDocument(docId)
      setDocuments((prev) => prev.filter((doc) => doc._id !== docId))
      setSelectedDocIds((prev) => prev.filter((id) => id !== docId))
    } catch (error) {
      setUploadError(
        error instanceof Error ? error.message : 'Unable to delete document.'
      )
    } finally {
      setDeletingDocId(null)
    }
  }

  const handleAskQuestion = async (question: string) => {
    try {
      setIsAsking(true)
      setChatError('')

      const result = await askDocumentQuestion(
        question,
        selectedDocIds.length > 0 ? selectedDocIds : undefined
      )

      setVectorStore(result.vectorStore)
      setMessages((prev) => [
        ...prev,
        result.userMessage,
        result.assistantMessage,
      ])
    } catch (error) {
      setChatError(
        error instanceof Error
          ? error.message
          : 'Unable to answer your question. Please try again.'
      )
    } finally {
      setIsAsking(false)
    }
  }

  const handleClearHistory = async () => {
    try {
      setChatError('')
      await clearDocumentChatHistory()
      setMessages([])
    } catch (error) {
      setChatError(
        error instanceof Error
          ? error.message
          : 'Unable to clear chat history.'
      )
    }
  }

  const scopeLabel =
    documents.length === 0
      ? 'No documents attached yet'
      : selectedDocIds.length > 0
        ? `Searching ${selectedDocIds.length} selected ${
            selectedDocIds.length === 1 ? 'document' : 'documents'
          }`
        : `Searching all ${documents.length} attached ${
            documents.length === 1 ? 'document' : 'documents'
          }`

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Document Intelligence &amp; Q&amp;A
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Upload PDF, DOCX, or TXT files and ask AI questions powered by RAG vector search.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-3.5 py-1.5 text-xs font-semibold text-indigo-700">
            <Database size={14} />
            {vectorStore === 'pinecone'
              ? 'Pinecone Vector DB'
              : 'MongoDB Atlas Vector Search'}
          </span>

          <span className="rounded-full bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700">
            {documents.length} {documents.length === 1 ? 'doc' : 'docs'} ·{' '}
            {totalChunks} vectors
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <div className="space-y-5 xl:col-span-1">
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="font-bold text-slate-900">Attach Documents</h2>
            <p className="mt-1 text-xs text-slate-500">
              Supports PDF, DOCX, and TXT up to 10 MB.
            </p>

            <div
              onDragOver={(event) => {
                event.preventDefault()
                setIsDragging(true)
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              className={`mt-4 rounded-xl border-2 border-dashed p-5 text-center transition ${
                isDragging
                  ? 'border-indigo-500 bg-indigo-50/70'
                  : 'border-slate-200 bg-slate-50/70 hover:border-indigo-300'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
                onChange={handleFileChange}
                disabled={isUploading}
                className="hidden"
                id="rag-document-upload"
              />

              {isUploading ? (
                <div className="flex flex-col items-center gap-2 py-2">
                  <Loader2 size={24} className="animate-spin text-indigo-600" />
                  <p className="text-xs font-semibold text-indigo-700">
                    Extracting text &amp; indexing embeddings...
                  </p>
                </div>
              ) : (
                <>
                  <UploadCloud
                    size={26}
                    className="mx-auto text-indigo-500"
                  />
                  <p className="mt-2 text-xs font-medium text-slate-700">
                    Drag &amp; drop a file here, or
                  </p>
                  <label
                    htmlFor="rag-document-upload"
                    className="mt-2 inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-indigo-700"
                  >
                    Browse PDF / DOCX / TXT
                  </label>
                </>
              )}
            </div>

            {uploadError && (
              <div
                role="alert"
                className="mt-3 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-700"
              >
                <AlertCircle size={14} className="mt-0.5 flex-shrink-0" />
                <span>{uploadError}</span>
              </div>
            )}

            {uploadSuccess && (
              <div className="mt-3 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs text-emerald-700">
                <CheckCircle2 size={14} className="mt-0.5 flex-shrink-0" />
                <span>{uploadSuccess}</span>
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="mb-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FileText size={17} className="text-indigo-600" />
                <h2 className="font-bold text-slate-900">
                  Indexed Library
                </h2>
              </div>

              {selectedDocIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedDocIds([])}
                  className="text-xs font-semibold text-indigo-600 hover:text-indigo-700"
                >
                  Use All ({documents.length})
                </button>
              )}
            </div>

            <p className="mb-3 text-[11px] text-slate-500">
              Select specific files to focus Q&amp;A, or leave unselected to search all.
            </p>

            {isLoadingDocs ? (
              <div className="flex items-center justify-center py-8 text-xs text-slate-500">
                <Loader2 size={16} className="mr-2 animate-spin text-indigo-600" />
                Loading documents...
              </div>
            ) : documents.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-5 text-center text-xs text-slate-500">
                No documents uploaded yet.
              </div>
            ) : (
              <ul className="max-h-[360px] space-y-2.5 overflow-y-auto pr-1">
                {documents.map((doc) => {
                  const isSelected = selectedDocIds.includes(doc._id)
                  const isDeleting = deletingDocId === doc._id

                  return (
                    <li
                      key={doc._id}
                      className={`rounded-xl border p-3 transition ${
                        isSelected
                          ? 'border-indigo-300 bg-indigo-50/40'
                          : 'border-slate-200 bg-slate-50/50 hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-start gap-2.5">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => handleToggleSelectDoc(doc._id)}
                          aria-label={`Select ${doc.originalName} for Q&A`}
                          className="mt-1 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                        />

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span
                              className={`rounded border px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                                extensionBadgeStyles[doc.fileExtension]
                              }`}
                            >
                              {doc.fileExtension}
                            </span>

                            <p
                              title={doc.originalName}
                              className="truncate text-xs font-semibold text-slate-800"
                            >
                              {doc.originalName}
                            </p>
                          </div>

                          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500">
                            <span>{formatBytes(doc.bytes)}</span>
                            <span>·</span>
                            <span>{doc.chunkCount} chunks</span>
                            <span>·</span>
                            <span>{formatRelativeTime(doc.createdAt)}</span>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => void handleDeleteDocument(doc._id)}
                          disabled={isDeleting || isAsking}
                          aria-label={`Delete ${doc.originalName}`}
                          className="rounded-lg p-1.5 text-slate-400 transition hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {isDeleting ? (
                            <Loader2 size={14} className="animate-spin" />
                          ) : (
                            <Trash2 size={14} />
                          )}
                        </button>
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>
        </div>

        <div className="xl:col-span-2">
          <DocumentChat
            messages={messages}
            isLoadingHistory={isLoadingHistory}
            isAsking={isAsking}
            hasDocuments={documents.length > 0}
            scopeLabel={scopeLabel}
            error={chatError}
            onAskQuestion={handleAskQuestion}
            onClearHistory={handleClearHistory}
          />
        </div>
      </div>
    </div>
  )
}

export default Documents
