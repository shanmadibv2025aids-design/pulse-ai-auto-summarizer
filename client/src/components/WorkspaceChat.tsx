import { useEffect, useRef, useState, type FormEvent } from 'react'
import { MessageSquare, Send, Users, AlertCircle, ArrowRight } from 'lucide-react'

import { useAuth } from '../context/AuthContext'
import { useSocket } from '../context/socketContext'
import { formatClockTime } from '../utils/formatRelativeTime'

interface WorkspaceChatProps {
  compact?: boolean
  onOpenFullChat?: () => void
}

function WorkspaceChat({
  compact = false,
  onOpenFullChat,
}: WorkspaceChatProps) {
  const { user } = useAuth()
  const {
    messages,
    onlineUsers,
    status,
    connectionError,
    sendMessage,
  } = useSocket()

  const [draft, setDraft] = useState('')
  const [isSending, setIsSending] = useState(false)
  const [sendError, setSendError] = useState('')
  const messagesEndRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages.length])

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()

    const trimmed = draft.trim()
    if (!trimmed || isSending) {
      return
    }

    setIsSending(true)
    setSendError('')

    try {
      await sendMessage(trimmed)
      setDraft('')
    } catch (error) {
      setSendError(
        error instanceof Error
          ? error.message
          : 'Unable to send message. Please try again.'
      )
    } finally {
      setIsSending(false)
    }
  }

  const isConnected = status === 'connected'

  return (
    <section className="flex flex-col rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
            <MessageSquare size={19} />
          </div>

          <div>
            <h2 className="font-bold text-slate-900">Workspace Chat</h2>
            <p className="text-xs text-slate-500">
              PulseWorks shared workspace room
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700">
            <Users size={13} />
            {onlineUsers.length} online
          </span>

          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${
              isConnected
                ? 'bg-emerald-50 text-emerald-700'
                : status === 'error'
                  ? 'bg-red-50 text-red-700'
                  : 'bg-amber-50 text-amber-700'
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                isConnected
                  ? 'bg-emerald-500'
                  : status === 'error'
                    ? 'bg-red-500'
                    : 'bg-amber-500'
              }`}
            />
            {isConnected
              ? 'Connected'
              : status === 'error'
                ? 'Auth/Socket Error'
                : 'Connecting'}
          </span>

          {onOpenFullChat && (
            <button
              type="button"
              onClick={onOpenFullChat}
              className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold text-blue-600 transition hover:bg-blue-50"
            >
              Expand <ArrowRight size={13} />
            </button>
          )}
        </div>
      </div>

      {connectionError && (
        <div
          role="alert"
          className="mx-5 mt-4 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700"
        >
          <AlertCircle size={15} className="flex-shrink-0" />
          <span>{connectionError}</span>
        </div>
      )}

      <div
        className={`flex-1 space-y-3 overflow-y-auto px-5 py-4 ${
          compact ? 'h-72' : 'h-[420px]'
        }`}
      >
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/60 p-6 text-center">
            <MessageSquare size={26} className="text-slate-400" />
            <p className="mt-3 text-sm font-medium text-slate-700">
              No messages in the workspace yet
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Start a real-time conversation with your teammates.
            </p>
          </div>
        ) : (
          messages.map((msg) => {
            const isOwnMessage = user?.id === msg.senderId

            return (
              <div
                key={msg.id}
                className={`flex flex-col ${
                  isOwnMessage ? 'items-end' : 'items-start'
                }`}
              >
                <div className="mb-1 flex items-center gap-2 px-1 text-[11px] text-slate-500">
                  <span className="font-semibold text-slate-700">
                    {isOwnMessage ? 'You' : msg.senderName}
                  </span>
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] capitalize text-slate-600">
                    {msg.senderRole}
                  </span>
                  <span>{formatClockTime(msg.createdAt)}</span>
                </div>

                <div
                  className={`max-w-[85%] break-words rounded-2xl px-4 py-2.5 text-sm shadow-xs ${
                    isOwnMessage
                      ? 'rounded-tr-sm bg-blue-600 text-white'
                      : 'rounded-tl-sm border border-slate-200 bg-slate-50 text-slate-800'
                  }`}
                >
                  {msg.content}
                </div>
              </div>
            )
          })
        )}
        <div ref={messagesEndRef} />
      </div>

      <form
        onSubmit={(event) => void handleSubmit(event)}
        className="border-t border-slate-100 px-5 py-4"
      >
        {sendError && (
          <p role="alert" className="mb-2 text-xs text-red-600">
            {sendError}
          </p>
        )}

        <div className="flex items-center gap-2">
          <input
            type="text"
            value={draft}
            onChange={(event) => {
              setDraft(event.target.value)
              if (sendError) setSendError('')
            }}
            placeholder={
              isConnected
                ? 'Message the PulseWorks workspace...'
                : 'Connecting to live workspace...'
            }
            maxLength={500}
            disabled={!isConnected || isSending}
            aria-label="Workspace chat message"
            className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:bg-white disabled:cursor-not-allowed disabled:opacity-60"
          />

          <button
            type="submit"
            disabled={!isConnected || isSending || draft.trim().length === 0}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Send size={16} />
            <span className="hidden sm:inline">
              {isSending ? 'Sending...' : 'Send'}
            </span>
          </button>
        </div>
      </form>
    </section>
  )
}

export default WorkspaceChat
