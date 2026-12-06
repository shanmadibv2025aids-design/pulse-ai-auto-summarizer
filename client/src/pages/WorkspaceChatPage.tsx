import { Users } from 'lucide-react'

import ActivityFeed from '../components/ActivityFeed'
import WorkspaceChat from '../components/WorkspaceChat'
import { useSocket } from '../context/socketContext'

function WorkspaceChatPage() {
  const { onlineUsers, status } = useSocket()

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Workspace Chat &amp; Live Activity
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Collaborate in real time across the shared PulseWorks workspace.
          </p>
        </div>

        <span
          className={`inline-flex items-center gap-2 self-start rounded-full px-3.5 py-1.5 text-xs font-semibold ${
            status === 'connected'
              ? 'bg-emerald-50 text-emerald-700'
              : status === 'error'
                ? 'bg-red-50 text-red-700'
                : 'bg-amber-50 text-amber-700'
          }`}
        >
          <span
            className={`h-2 w-2 rounded-full ${
              status === 'connected'
                ? 'animate-pulse bg-emerald-500'
                : status === 'error'
                  ? 'bg-red-500'
                  : 'bg-amber-500'
            }`}
          />
          {status === 'connected'
            ? 'Socket.io Authenticated & Live'
            : status === 'error'
              ? 'Connection Failed'
              : 'Connecting to Workspace...'}
        </span>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          <WorkspaceChat />
        </div>

        <div className="space-y-6">
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Users size={18} className="text-indigo-600" />
                <h2 className="font-bold text-slate-900">Online Members</h2>
              </div>

              <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
                {onlineUsers.length}
              </span>
            </div>

            {onlineUsers.length === 0 ? (
              <p className="text-xs text-slate-500">
                No active members connected right now.
              </p>
            ) : (
              <ul className="space-y-2.5">
                {onlineUsers.map((member) => (
                  <li
                    key={member.id}
                    className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2"
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="h-2 w-2 rounded-full bg-emerald-500" />
                      <span className="text-sm font-medium text-slate-800">
                        {member.name}
                      </span>
                    </div>

                    <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-medium capitalize text-slate-600">
                      {member.role}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <ActivityFeed />
        </div>
      </div>
    </div>
  )
}

export default WorkspaceChatPage
