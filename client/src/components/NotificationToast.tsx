import { Bell, CheckCircle2, MessageSquare, X } from 'lucide-react'

import { useSocket } from '../context/socketContext'

function NotificationToast() {
  const { activeToast, dismissToast, markNotificationRead } = useSocket()

  if (!activeToast) {
    return null
  }

  const Icon =
    activeToast.category === 'chat'
      ? MessageSquare
      : activeToast.category === 'task'
        ? CheckCircle2
        : Bell

  const iconColors =
    activeToast.category === 'chat'
      ? 'bg-blue-50 text-blue-600'
      : activeToast.category === 'task'
        ? 'bg-emerald-50 text-emerald-600'
        : 'bg-indigo-50 text-indigo-600'

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-5 right-5 z-50 w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-4 shadow-xl"
    >
      <div className="flex items-start gap-3">
        <div
          className={`flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl ${iconColors}`}
        >
          <Icon size={18} />
        </div>

        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-slate-900">
            {activeToast.title}
          </p>
          <p className="mt-1 break-words text-xs text-slate-600">
            {activeToast.message}
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            markNotificationRead(activeToast.id)
            dismissToast()
          }}
          aria-label="Dismiss notification"
          className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
        >
          <X size={16} />
        </button>
      </div>
    </div>
  )
}

export default NotificationToast
