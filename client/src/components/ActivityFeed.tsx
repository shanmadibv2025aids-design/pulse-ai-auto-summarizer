import {
  CheckCircle2,
  PlusCircle,
  RefreshCw,
  Trash2,
  Activity,
} from 'lucide-react'

import { useSocket } from '../context/socketContext'
import type { ActivityType } from '../types/realtime'
import { formatRelativeTime } from '../utils/formatRelativeTime'

const activityMeta: Record<
  ActivityType,
  {
    label: string
    icon: typeof CheckCircle2
    color: string
    badge: string
  }
> = {
  task_created: {
    label: 'Created',
    icon: PlusCircle,
    color: 'text-blue-600 bg-blue-50',
    badge: 'bg-blue-50 text-blue-700',
  },
  task_updated: {
    label: 'Updated',
    icon: RefreshCw,
    color: 'text-violet-600 bg-violet-50',
    badge: 'bg-violet-50 text-violet-700',
  },
  task_completed: {
    label: 'Completed',
    icon: CheckCircle2,
    color: 'text-emerald-600 bg-emerald-50',
    badge: 'bg-emerald-50 text-emerald-700',
  },
  task_deleted: {
    label: 'Deleted',
    icon: Trash2,
    color: 'text-red-600 bg-red-50',
    badge: 'bg-red-50 text-red-700',
  },
}

interface ActivityFeedProps {
  limit?: number
}

function ActivityFeed({ limit }: ActivityFeedProps) {
  const { activities, status } = useSocket()

  const visibleActivities =
    typeof limit === 'number' ? activities.slice(0, limit) : activities

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-6 flex items-center justify-between gap-2">
        <div>
          <h2 className="font-bold text-slate-900">Recent Activity</h2>
          <p className="mt-1 text-xs text-slate-500">
            Live task updates across PulseWorks
          </p>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${
            status === 'connected'
              ? 'bg-emerald-50 text-emerald-700'
              : status === 'error'
                ? 'bg-red-50 text-red-700'
                : 'bg-slate-100 text-slate-600'
          }`}
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              status === 'connected'
                ? 'animate-pulse bg-emerald-500'
                : status === 'error'
                  ? 'bg-red-500'
                  : 'bg-slate-400'
            }`}
          />
          {status === 'connected'
            ? 'Live'
            : status === 'connecting'
              ? 'Connecting'
              : 'Offline'}
        </span>
      </div>

      {visibleActivities.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 px-4 py-8 text-center">
          <Activity size={24} className="mx-auto text-slate-400" />
          <p className="mt-3 text-sm font-medium text-slate-700">
            No workspace activity yet
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Create, update, or complete a task to see live updates here.
          </p>
        </div>
      ) : (
        <div className="max-h-[420px] space-y-4 overflow-y-auto pr-1">
          {visibleActivities.map((activity) => {
            const meta = activityMeta[activity.type]
            const Icon = meta.icon

            return (
              <div
                key={activity.id}
                className="flex gap-3 rounded-xl p-2 transition hover:bg-slate-50"
              >
                <div
                  className={`flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl ${meta.color}`}
                >
                  <Icon size={18} />
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${meta.badge}`}
                    >
                      {meta.label}
                    </span>

                    {activity.priority && (
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                        {activity.priority}
                      </span>
                    )}
                  </div>

                  <p className="mt-1.5 break-words text-sm font-medium text-slate-800">
                    {activity.message}
                  </p>

                  <p className="mt-1 text-[11px] text-slate-400">
                    {formatRelativeTime(activity.createdAt)}
                  </p>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}

export default ActivityFeed
