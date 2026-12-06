
import { useState } from 'react'
import {
  Activity,
  Bell,
  Search,
  Menu,
  X,
  UserRound,
  Settings,
  LogOut,
  CheckCheck,
  Trash2,
  MessageSquare,
  CheckCircle2,
} from 'lucide-react'

import type { AuthUser } from '../types/auth'
import { useSocket } from '../context/socketContext'
import { formatRelativeTime } from '../utils/formatRelativeTime'

interface NavbarProps {
  user: AuthUser
  onLogout: () => Promise<void>
  onNavigate?: (page: string) => void
}

function Navbar({ user, onLogout, onNavigate }: NavbarProps) {
  const {
    notifications,
    unreadCount,
    status,
    markNotificationRead,
    markAllNotificationsRead,
    clearNotifications,
  } = useSocket()

  const [menuOpen, setMenuOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const [isLoggingOut, setIsLoggingOut] = useState(false)
  const [logoutError, setLogoutError] = useState('')

  const handleLogout = async () => {
    setLogoutError('')
    setIsLoggingOut(true)

    try {
      await onLogout()
    } catch (error) {
      setLogoutError(
        error instanceof Error
          ? error.message
          : 'Unable to sign out. Please try again.'
      )
    } finally {
      setIsLoggingOut(false)
    }
  }

  const initials = user.name
    .split(' ')
    .filter(Boolean)
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()

  return (
    <nav className="sticky top-0 z-50 w-full border-b border-slate-700 bg-[#101B31]">
      <div className="mx-auto max-w-[1600px] px-4 md:px-8">
        <div className="flex h-20 items-center justify-between">

          {/* BRAND */}

          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600">
              <Activity size={23} className="text-white" />
            </div>

            <div>
              <h1 className="text-xl font-bold tracking-wide text-white">
                PulseWorks
              </h1>

              <p className="text-[10px] tracking-[3px] text-slate-400">
                AI WORKSPACE
              </p>
            </div>
          </div>

          {/* DESKTOP SEARCH */}

          <div className="mx-10 hidden max-w-md flex-1 items-center md:flex">
            <div className="relative w-full">
              <Search
                size={18}
                className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"
              />

              <input
                type="text"
                placeholder="Search workspace..."
                className="w-full rounded-xl border border-slate-700 bg-[#1D2B43] py-2.5 pl-11 pr-4 text-sm text-white outline-none transition placeholder:text-slate-400 focus:border-blue-500"
              />
            </div>
          </div>

          {/* RIGHT ACTIONS */}

          <div className="flex items-center gap-2 md:gap-5">

            {/* LIVE SOCKET STATUS */}

            <span
              className={`hidden items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium lg:inline-flex ${
                status === 'connected'
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                  : status === 'error'
                    ? 'border-red-500/30 bg-red-500/10 text-red-300'
                    : 'border-slate-600 bg-slate-800 text-slate-300'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  status === 'connected'
                    ? 'animate-pulse bg-emerald-400'
                    : status === 'error'
                      ? 'bg-red-400'
                      : 'bg-amber-400'
                }`}
              />
              {status === 'connected'
                ? 'Live'
                : status === 'error'
                  ? 'Socket Error'
                  : 'Connecting'}
            </span>

            {/* MOBILE SEARCH */}

            <button
              type="button"
              onClick={() => setSearchOpen(!searchOpen)}
              className="rounded-lg p-2 text-slate-300 hover:bg-slate-700 md:hidden"
              aria-label="Toggle search"
            >
              <Search size={20} />
            </button>

            {/* NOTIFICATIONS */}

            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setNotificationsOpen(!notificationsOpen)
                  setProfileOpen(false)
                }}
                className="relative rounded-xl p-2.5 text-slate-300 transition hover:bg-slate-700"
                aria-label="Notifications"
                aria-expanded={notificationsOpen}
              >
                <Bell size={21} />

                {unreadCount > 0 && (
                  <span className="absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full border-2 border-[#101B31] bg-red-500 px-1 text-[10px] font-bold text-white">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </button>

              {notificationsOpen && (
                <div className="absolute right-0 top-14 w-80 rounded-2xl border border-slate-200 bg-white p-4 text-slate-800 shadow-xl sm:w-96">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-semibold text-slate-900">
                        Notifications
                      </h3>
                      {unreadCount > 0 && (
                        <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700">
                          {unreadCount} new
                        </span>
                      )}
                    </div>

                    {notifications.length > 0 && (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={markAllNotificationsRead}
                          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-blue-600 hover:bg-blue-50"
                          title="Mark all as read"
                        >
                          <CheckCheck size={14} />
                          Read all
                        </button>

                        <button
                          type="button"
                          onClick={clearNotifications}
                          className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                          aria-label="Clear notifications"
                          title="Clear all"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    )}
                  </div>

                  {notifications.length === 0 ? (
                    <p className="py-6 text-center text-sm text-slate-500">
                      You&apos;re all caught up!
                    </p>
                  ) : (
                    <div className="mt-3 max-h-80 space-y-2 overflow-y-auto pr-1">
                      {notifications.map((item) => {
                        const ItemIcon =
                          item.category === 'chat'
                            ? MessageSquare
                            : item.category === 'task'
                              ? CheckCircle2
                              : Bell

                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => markNotificationRead(item.id)}
                            className={`flex w-full items-start gap-3 rounded-xl p-2.5 text-left transition ${
                              item.read
                                ? 'bg-white hover:bg-slate-50'
                                : 'bg-blue-50/60 hover:bg-blue-50'
                            }`}
                          >
                            <div
                              className={`mt-0.5 flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg ${
                                item.category === 'chat'
                                  ? 'bg-blue-100 text-blue-600'
                                  : item.category === 'task'
                                    ? 'bg-emerald-100 text-emerald-600'
                                    : 'bg-indigo-100 text-indigo-600'
                              }`}
                            >
                              <ItemIcon size={15} />
                            </div>

                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <p className="truncate text-xs font-semibold text-slate-900">
                                  {item.title}
                                </p>
                                {!item.read && (
                                  <span className="h-2 w-2 flex-shrink-0 rounded-full bg-blue-600" />
                                )}
                              </div>

                              <p className="mt-0.5 break-words text-xs text-slate-600">
                                {item.message}
                              </p>

                              <p className="mt-1 text-[10px] text-slate-400">
                                {formatRelativeTime(item.createdAt)}
                              </p>
                            </div>
                          </button>
                        )
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* DESKTOP PROFILE */}

            <div className="relative hidden sm:block">
              <button
                type="button"
                onClick={() => setProfileOpen(!profileOpen)}
                className="flex items-center gap-2 rounded-xl p-1.5 transition hover:bg-slate-700"
                aria-expanded={profileOpen}
              >
                <div className="flex h-9 w-9 items-center justify-center rounded-full bg-blue-600 font-semibold text-white">
                  {initials}
                </div>

                <div className="hidden text-left lg:block">
                  <p className="text-sm font-medium text-white">
                    {user.name}
                  </p>

                  <p className="text-xs capitalize text-slate-400">
                    {user.role}
                  </p>
                </div>
              </button>

              {profileOpen && (
                <div className="absolute right-0 top-14 w-60 rounded-xl border border-slate-200 bg-white p-2 text-slate-800 shadow-xl">
                  <div className="border-b border-slate-100 px-3 py-3">
                    <p className="truncate text-sm font-semibold">
                      {user.name}
                    </p>

                    <p className="mt-1 truncate text-xs text-slate-500">
                      {user.email}
                    </p>

                    <span className="mt-2 inline-block rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-semibold capitalize text-indigo-700">
                      {user.role}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => setProfileOpen(false)}
                    className="flex w-full items-center gap-3 rounded-lg p-3 text-sm hover:bg-slate-100"
                  >
                    <UserRound size={17} />
                    My Profile
                  </button>

                  <button
                    type="button"
                    onClick={() => setProfileOpen(false)}
                    className="flex w-full items-center gap-3 rounded-lg p-3 text-sm hover:bg-slate-100"
                  >
                    <Settings size={17} />
                    Settings
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleLogout()}
                    disabled={isLoggingOut}
                    className="flex w-full items-center gap-3 rounded-lg p-3 text-sm text-red-600 hover:bg-red-50 disabled:opacity-50"
                  >
                    <LogOut size={17} />
                    {isLoggingOut ? 'Signing out...' : 'Sign Out'}
                  </button>

                  {logoutError && (
                    <p role="alert" className="px-3 py-2 text-xs text-red-600">
                      {logoutError}
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* MOBILE MENU */}

            <button
              type="button"
              onClick={() => setMenuOpen(!menuOpen)}
              className="rounded-lg p-2 text-slate-300 hover:bg-slate-700 md:hidden"
              aria-label="Toggle navigation menu"
              aria-expanded={menuOpen}
            >
              {menuOpen ? <X size={22} /> : <Menu size={22} />}
            </button>
          </div>
        </div>

        {/* MOBILE SEARCH */}

        {searchOpen && (
          <div className="pb-4 md:hidden">
            <input
              type="text"
              placeholder="Search workspace..."
              className="w-full rounded-xl border border-slate-700 bg-[#1D2B43] px-4 py-3 text-sm text-white outline-none focus:border-blue-500"
            />
          </div>
        )}

        {/* MOBILE NAVIGATION */}

        {menuOpen && (
          <div className="space-y-2 border-t border-slate-700 py-4 md:hidden">
            {[
              'Dashboard',
              'My Tasks',
              'Workspace Chat',
              'Documents',
              'Team Members',
              'Analytics',
              'Settings',
            ].map(
              (item) => (
                <button
                  key={item}
                  type="button"
                  className="block w-full rounded-lg px-4 py-3 text-left text-sm text-slate-300 hover:bg-slate-700 hover:text-white"
                  onClick={() => {
                    onNavigate?.(item)
                    setMenuOpen(false)
                  }}
                >
                  {item}
                </button>
              )
            )}

            <div className="mt-3 border-t border-slate-700 pt-3">
              <div className="px-4 py-2">
                <p className="text-sm font-semibold text-white">
                  {user.name}
                </p>

                <p className="mt-1 text-xs capitalize text-slate-400">
                  {user.role}
                </p>
              </div>

              <button
                type="button"
                onClick={() => void handleLogout()}
                disabled={isLoggingOut}
                className="flex w-full items-center gap-3 rounded-lg px-4 py-3 text-sm text-red-400 hover:bg-slate-700 disabled:opacity-50"
              >
                <LogOut size={17} />
                {isLoggingOut ? 'Signing out...' : 'Sign Out'}
              </button>

              {logoutError && (
                <p role="alert" className="px-4 py-2 text-xs text-red-400">
                  {logoutError}
                </p>
              )}
            </div>
          </div>
        )}
      </div>
    </nav>
  )
}

export default Navbar
