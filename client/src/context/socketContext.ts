import { createContext, useContext } from 'react'

import type {
  ClientNotification,
  SocketConnectionStatus,
  SocketUser,
  WorkspaceActivityEvent,
  WorkspaceChatMessage,
} from '../types/realtime'

export interface SocketContextValue {
  status: SocketConnectionStatus
  connectionError: string
  messages: WorkspaceChatMessage[]
  activities: WorkspaceActivityEvent[]
  notifications: ClientNotification[]
  onlineUsers: SocketUser[]
  unreadCount: number
  activeToast: ClientNotification | null
  sendMessage: (content: string) => Promise<void>
  markNotificationRead: (id: string) => void
  markAllNotificationsRead: () => void
  clearNotifications: () => void
  dismissToast: () => void
}

export const SocketContext = createContext<SocketContextValue | undefined>(
  undefined
)

export function useSocket(): SocketContextValue {
  const context = useContext(SocketContext)

  if (!context) {
    throw new Error('useSocket must be used inside a SocketProvider.')
  }

  return context
}
