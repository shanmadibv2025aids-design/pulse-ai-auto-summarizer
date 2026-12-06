import type { UserRole } from '../models/User.js'

export type ActivityType =
  | 'task_created'
  | 'task_updated'
  | 'task_completed'
  | 'task_deleted'

export type NotificationCategory = 'task' | 'chat' | 'system'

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
  status?: string | undefined
  priority?: string | undefined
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
  actorId?: string | undefined
  actorName?: string | undefined
  taskId?: string | undefined
  createdAt: string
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
  error?: string | undefined
  message?: WorkspaceChatMessage | undefined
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
    callback?: (ack: ChatSendAck) => void
  ) => void
}

export type InterServerEvents = Record<string, never>

export interface SocketData {
  user: SocketUser
}
