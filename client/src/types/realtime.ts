import type { UserRole } from './auth'

export type ActivityType =
  | 'task_created'
  | 'task_updated'
  | 'task_completed'
  | 'task_deleted'

export type NotificationCategory = 'task' | 'chat' | 'system'

export type SocketConnectionStatus =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'error'

export interface SocketUser {
  id: string
  name: string
  role: UserRole
}

export interface WorkspaceChatMessage {
  id: string
  senderId: string
  senderName: string
  senderRole: UserRole
  content: string
  createdAt: string
}

export interface WorkspaceActivityEvent {
  id: string
  type: ActivityType
  taskId: string
  taskTitle: string
  status?: string
  priority?: string
  actorId: string
  actorName: string
  message: string
  createdAt: string
}

export interface WorkspaceNotification {
  id: string
  category: NotificationCategory
  title: string
  message: string
  actorId?: string
  actorName?: string
  taskId?: string
  createdAt: string
}

export interface ClientNotification extends WorkspaceNotification {
  read: boolean
}

export interface WorkspaceHistoryPayload {
  messages: WorkspaceChatMessage[]
  activities: WorkspaceActivityEvent[]
  onlineUsers: SocketUser[]
}

export interface ChatSendPayload {
  content: string
}

export interface ChatSendAck {
  ok: boolean
  error?: string
  message?: WorkspaceChatMessage
}

export interface ServerToClientEvents {
  'workspace:history': (payload: WorkspaceHistoryPayload) => void
  'workspace:presence': (users: SocketUser[]) => void
  'chat:message': (message: WorkspaceChatMessage) => void
  'activity:new': (activity: WorkspaceActivityEvent) => void
  'notification:new': (notification: WorkspaceNotification) => void
}

export interface ClientToServerEvents {
  'chat:send': (
    payload: ChatSendPayload,
    callback: (ack: ChatSendAck) => void
  ) => void
}
