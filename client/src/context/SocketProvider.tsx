import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { io, type Socket } from 'socket.io-client'

import { useAuth } from './AuthContext'
import { SocketContext, type SocketContextValue } from './socketContext'
import type {
  ClientNotification,
  ClientToServerEvents,
  ServerToClientEvents,
  SocketConnectionStatus,
  SocketUser,
  WorkspaceActivityEvent,
  WorkspaceChatMessage,
} from '../types/realtime'

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api'

const SOCKET_ORIGIN = new URL(API_BASE_URL, window.location.origin).origin

const MAX_ACTIVITIES = 50
const MAX_NOTIFICATIONS = 30
const TOAST_DURATION_MS = 4500

interface SocketProviderProps {
  children: ReactNode
}

type TypedClientSocket = Socket<ServerToClientEvents, ClientToServerEvents>

export function SocketProvider({ children }: SocketProviderProps) {
  const { user, isLoading: isAuthLoading } = useAuth()
  const activeUserId = !isAuthLoading && user ? user.id : null

  const socketRef = useRef<TypedClientSocket | null>(null)
  const toastTimerRef = useRef<number | null>(null)

  const [sessionState, setSessionState] = useState<{
    userId: string | null
    status: SocketConnectionStatus
    connectionError: string
    messages: WorkspaceChatMessage[]
    activities: WorkspaceActivityEvent[]
    notifications: ClientNotification[]
    onlineUsers: SocketUser[]
    activeToast: ClientNotification | null
  }>({
    userId: null,
    status: 'disconnected',
    connectionError: '',
    messages: [],
    activities: [],
    notifications: [],
    onlineUsers: [],
    activeToast: null,
  })

  const clearToastTimer = useCallback(() => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current)
      toastTimerRef.current = null
    }
  }, [])

  useEffect(() => {
    if (!activeUserId) {
      return
    }

    const socket: TypedClientSocket = io(SOCKET_ORIGIN, {
      withCredentials: true,
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: 5,
      reconnectionDelay: 1000,
    })

    socketRef.current = socket

    socket.on('connect', () => {
      setSessionState((prev) => ({
        ...(prev.userId === activeUserId
          ? prev
          : {
              userId: activeUserId,
              messages: [],
              activities: [],
              notifications: [],
              onlineUsers: [],
              activeToast: null,
            }),
        userId: activeUserId,
        status: 'connected',
        connectionError: '',
      }))
    })

    socket.on('disconnect', () => {
      setSessionState((prev) => ({
        ...prev,
        status: 'disconnected',
      }))
    })

    socket.on('connect_error', (error) => {
      setSessionState((prev) => ({
        ...prev,
        userId: activeUserId,
        status: 'error',
        connectionError:
          error.message || 'Unable to connect to live workspace.',
      }))
    })

    socket.on('workspace:history', (payload) => {
      setSessionState((prev) => ({
        ...prev,
        userId: activeUserId,
        messages: payload.messages,
        activities: payload.activities,
        onlineUsers: payload.onlineUsers,
      }))
    })

    socket.on('workspace:presence', (users) => {
      setSessionState((prev) => ({
        ...prev,
        onlineUsers: users,
      }))
    })

    socket.on('chat:message', (message) => {
      setSessionState((prev) => {
        if (prev.messages.some((item) => item.id === message.id)) {
          return prev
        }

        return {
          ...prev,
          messages: [...prev.messages, message],
        }
      })
    })

    socket.on('activity:new', (activity) => {
      setSessionState((prev) => {
        if (prev.activities.some((item) => item.id === activity.id)) {
          return prev
        }

        return {
          ...prev,
          activities: [activity, ...prev.activities].slice(0, MAX_ACTIVITIES),
        }
      })
    })

    socket.on('notification:new', (notification) => {
      const clientNotification: ClientNotification = {
        ...notification,
        read: false,
      }

      setSessionState((prev) => {
        if (
          prev.notifications.some((item) => item.id === clientNotification.id)
        ) {
          return prev
        }

        return {
          ...prev,
          notifications: [clientNotification, ...prev.notifications].slice(
            0,
            MAX_NOTIFICATIONS
          ),
          activeToast: clientNotification,
        }
      })

      clearToastTimer()
      toastTimerRef.current = window.setTimeout(() => {
        setSessionState((prev) => ({
          ...prev,
          activeToast: null,
        }))
        toastTimerRef.current = null
      }, TOAST_DURATION_MS)
    })

    return () => {
      clearToastTimer()
      socket.removeAllListeners()
      socket.disconnect()
      if (socketRef.current === socket) {
        socketRef.current = null
      }
    }
  }, [activeUserId, clearToastTimer])

  const sendMessage = useCallback(async (content: string): Promise<void> => {
    const trimmed = content.trim()

    if (!trimmed) {
      throw new Error('Message cannot be empty.')
    }

    const socket = socketRef.current

    if (!socket || !socket.connected) {
      throw new Error('Live workspace connection is not ready.')
    }

    const ack = await socket
      .timeout(5000)
      .emitWithAck('chat:send', { content: trimmed })

    if (!ack?.ok) {
      throw new Error(ack?.error || 'Unable to send message.')
    }
  }, [])

  const markNotificationRead = useCallback((id: string) => {
    setSessionState((prev) => ({
      ...prev,
      notifications: prev.notifications.map((item) =>
        item.id === id ? { ...item, read: true } : item
      ),
    }))
  }, [])

  const markAllNotificationsRead = useCallback(() => {
    setSessionState((prev) => ({
      ...prev,
      notifications: prev.notifications.map((item) => ({
        ...item,
        read: true,
      })),
    }))
  }, [])

  const clearNotifications = useCallback(() => {
    setSessionState((prev) => ({
      ...prev,
      notifications: [],
    }))
  }, [])

  const dismissToast = useCallback(() => {
    clearToastTimer()
    setSessionState((prev) => ({
      ...prev,
      activeToast: null,
    }))
  }, [clearToastTimer])

  const isCurrentSession =
    activeUserId !== null && sessionState.userId === activeUserId

  const value = useMemo<SocketContextValue>(() => {
    const notifications = isCurrentSession ? sessionState.notifications : []

    return {
      status: activeUserId
        ? isCurrentSession
          ? sessionState.status
          : 'connecting'
        : 'disconnected',
      connectionError: isCurrentSession ? sessionState.connectionError : '',
      messages: isCurrentSession ? sessionState.messages : [],
      activities: isCurrentSession ? sessionState.activities : [],
      notifications,
      onlineUsers: isCurrentSession ? sessionState.onlineUsers : [],
      unreadCount: notifications.filter((item) => !item.read).length,
      activeToast: isCurrentSession ? sessionState.activeToast : null,
      sendMessage,
      markNotificationRead,
      markAllNotificationsRead,
      clearNotifications,
      dismissToast,
    }
  }, [
    activeUserId,
    isCurrentSession,
    sessionState,
    sendMessage,
    markNotificationRead,
    markAllNotificationsRead,
    clearNotifications,
    dismissToast,
  ])

  return (
    <SocketContext.Provider value={value}>{children}</SocketContext.Provider>
  )
}
