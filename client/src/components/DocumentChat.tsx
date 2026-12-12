import { useEffect, useRef, useState, type FormEvent } from 'react'
import {
  AlertCircle,
  BookOpen,
  ChevronDown,
  ChevronUp,
  FileText,
  Loader2,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react'

import type { DocumentQaMessage } from '../types/document'
import { formatClockTime } from '../utils/formatRelativeTime'

interface DocumentChatProps {
  messages: DocumentQaMessage[]
  isLoadingHistory: boolean
  isAsking: boolean
  hasDocuments: boolean
  scopeLabel: string
  error: string
  onAskQuestion: (question: string) => Promise<void>
  onClearHistory: () => Promise<void>
}

const SUGGESTED_QUESTIONS = [
  'Summarize the key points of these documents.',
  'What are the main action items, deadlines, or next steps?',
  'List any important numbers, dates, or requirements mentioned.',
]

function DocumentChat({
  messages,
  isLoadingHistory,
  isAsking,
  hasDocuments,
  scopeLabel,
  error,
  onAskQuestion,
  onClearHistory,
}: DocumentChatProps) {
  const [question, setQuestion] = useState('')
  const [expandedSources, setExpandedSources] = useState<Record<string, boolean>>({})
  const [isClearing, setIsClearing] = useState(false)
  const messagesEndRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages.length, isAsking])

  const toggleSources = (messageId: string) => {
    setExpandedSources((prev) => ({
      ...prev,
      [messageId]: !prev[messageId],
    }))
  }

  const submitQuestion = async (text: string) => {
    const trimmed = text.trim()
    if (!trimmed || isAsking || !hasDocuments) return

    setQuestion('')
    await onAskQuestion(trimmed)
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    await submitQuestion(question)
  }

  const handleClear = async () => {
    if (isClearing || messages.length === 0) return
    setIsClearing(true)
    try {
      await onClearHistory()
    } finally {
      setIsClearing(false)
    }
  }

  return (
    <section className="flex flex-col rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
            <Sparkles size={19} />
          </div>

          <div>
            <h2 className="font-bold text-slate-900">
              Document Q&amp;A Assistant
            </h2>
            <p className="text-xs text-slate-500">{scopeLabel}</p>
          </div>
        </div>

        {messages.length > 0 && (
          <button
            type="button"
            onClick={() => void handleClear()}
            disabled={isClearing || isAsking}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isClearing ? (
              <Loader2 size={13} className="animate-spin" />
            ) : (
              <Trash2 size={13} />
            )}
            Clear Chat
          </button>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="mx-5 mt-4 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700"
        >
          <AlertCircle size={15} className="flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="h-[460px] space-y-4 overflow-y-auto px-5 py-4">
        {isLoadingHistory ? (
          <div className="flex h-full items-center justify-center">
            <div className="flex items-center gap-2 text-sm text-slate-500">
              <Loader2 size={18} className="animate-spin text-indigo-600" />
              <span>Loading Q&amp;A conversation...</span>
            </div>
          </div>
        ) : messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/60 p-6 text-center">
            <BookOpen size={28} className="text-indigo-500" />
            <p className="mt-3 text-sm font-semibold text-slate-800">
              {hasDocuments
                ? 'Ask anything about your attached documents'
                : 'Upload a document to start asking questions'}
            </p>
            <p className="mt-1 max-w-md text-xs text-slate-500">
              {hasDocuments
                ? 'PulseWorks AI retrieves the most relevant sections using vector search and writes grounded answers with citations.'
                : 'Attach a PDF, DOCX, or TXT file on the left. Text will be chunked, embedded, and indexed automatically.'}
            </p>

            {hasDocuments && (
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                {SUGGESTED_QUESTIONS.map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    disabled={isAsking}
                    onClick={() => void submitQuestion(suggestion)}
                    className="rounded-xl border border-indigo-200 bg-white px-3 py-2 text-xs font-medium text-indigo-700 transition hover:border-indigo-300 hover:bg-indigo-50 disabled:opacity-50"
                  >
                    {suggestion}
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : (
          messages.map((msg) => {
            const isUser = msg.role === 'user'
            const isSourcesOpen = Boolean(expandedSources[msg._id])

            return (
              <div
                key={msg._id}
                className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
              >
                <div className="mb-1 flex items-center gap-2 px-1 text-[11px] text-slate-500">
                  <span className="font-semibold text-slate-700">
                    {isUser ? 'You' : 'PulseWorks AI'}
                  </span>
                  {!isUser && msg.vectorStore && (
                    <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-medium uppercase text-indigo-700">
                      {msg.vectorStore === 'pinecone' ? 'Pinecone' : 'MongoDB Vector'}
                    </span>
                  )}
                  <span>{formatClockTime(msg.createdAt)}</span>
                </div>

                <div
                  className={`max-w-[88%] break-words rounded-2xl px-4 py-3 text-sm leading-relaxed shadow-xs ${
                    isUser
                      ? 'rounded-tr-sm bg-indigo-600 text-white'
                      : 'rounded-tl-sm border border-slate-200 bg-slate-50 text-slate-800'
                  }`}
                >
                  <p className="whitespace-pre-wrap">{msg.content}</p>

                  {!isUser && msg.sources && msg.sources.length > 0 && (
                    <div className="mt-3 border-t border-slate-200/80 pt-2.5">
                      <button
                        type="button"
                        onClick={() => toggleSources(msg._id)}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 hover:text-indigo-700"
                      >
                        <FileText size={13} />
                        <span>
                          {msg.sources.length} Source{' '}
                          {msg.sources.length === 1 ? 'Excerpt' : 'Excerpts'}
                        </span>
                        {isSourcesOpen ? (
                          <ChevronUp size={14} />
                        ) : (
                          <ChevronDown size={14} />
                        )}
                      </button>

                      {isSourcesOpen && (
                        <div className="mt-2.5 space-y-2">
                          {msg.sources.map((source, index) => (
                            <div
                              key={`${source.documentId}-${source.chunkIndex}-${index}`}
                              className="rounded-xl border border-slate-200 bg-white p-2.5 text-xs text-slate-600"
                            >
                              <div className="flex items-center justify-between gap-2 font-semibold text-slate-800">
                                <span className="truncate">
                                  {source.documentName} · Chunk #{source.chunkIndex + 1}
                                </span>
                                <span className="flex-shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                                  {Math.max(0, Math.round(source.score * 100))}% match
                                </span>
                              </div>
                              <p className="mt-1 leading-relaxed text-slate-600">
                                {source.excerpt}
                              </p>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )
          })
        )}

        {isAsking && (
          <div className="flex flex-col items-start">
            <div className="mb-1 px-1 text-[11px] font-semibold text-slate-600">
              PulseWorks AI
            </div>
            <div className="inline-flex items-center gap-2 rounded-2xl rounded-tl-sm border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600">
              <Loader2 size={16} className="animate-spin text-indigo-600" />
              <span>Searching document vectors and generating answer...</span>
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      <form
        onSubmit={(event) => void handleSubmit(event)}
        className="border-t border-slate-100 px-5 py-4"
      >
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            placeholder={
              hasDocuments
                ? 'Ask a question about your uploaded documents...'
                : 'Upload a PDF, DOCX, or TXT document first...'
            }
            maxLength={1000}
            disabled={!hasDocuments || isAsking}
            aria-label="Ask a question about attached documents"
            className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white disabled:cursor-not-allowed disabled:opacity-60"
          />

          <button
            type="submit"
            disabled={!hasDocuments || isAsking || question.trim().length < 2}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isAsking ? (
              <Loader2 size={16} className="animate-spin" />
            ) : (
              <Send size={16} />
            )}
            <span className="hidden sm:inline">
              {isAsking ? 'Thinking...' : 'Ask AI'}
            </span>
          </button>
        </div>
      </form>
    </section>
  )
}

export default DocumentChat
