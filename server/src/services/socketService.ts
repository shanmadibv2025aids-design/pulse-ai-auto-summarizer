import crypto from 'node:crypto'
import type { Server as HttpServer } from 'node:http'
import { Server } from 'socket.io'
import { z } from 'zod'

import { env } from '../config/env.js'
import { ActivityLog } from '../models/ActivityLog.js'
import { ChatMessage } from '../models/ChatMessage.js'
import { User } from '../models/User.js'
import type {
  ActivityType,
  ClientToServerEvents,
  InterServerEvents,
  ServerToClientEvents,
  SocketData,
  SocketUser,
  WorkspaceActivityEvent,
  WorkspaceChatMessage,
  WorkspaceNotification,
} from '../types/socket.js'
import { getAuthCookieName, verifyToken } from './authService.js'

const WORKSPACE_ROOM = 'pulseworks:workspace'

const getUserRoom = (userId: string): string => `user:${userId}`

const chatSendSchema = z.object({
  content: z
    .string()
    .trim()
    .min(1, 'Message cannot be empty')
    .max(500, 'Message cannot exceed 500 characters'),
})

type TypedSocketServer = Server<
  ClientToServerEvents,
  ServerToClientEvents,
  InterServerEvents,
  SocketData
>

interface PresenceEntry {
  user: SocketUser
  socketIds: Set<string>
}

let ioInstance: TypedSocketServer | null = null
const onlineUsersMap = new Map<string, PresenceEntry>()

function safeDecodeURIComponent(value: string): string {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

export function parseCookies(
  cookieHeader: string | undefined
): Record<string, string> {
  if (!cookieHeader) {
    return {}
  }

  const cookies: Record<string, string> = {}

  for (const segment of cookieHeader.split(';')) {
    const separatorIndex = segment.indexOf('=')
    if (separatorIndex <= 0) {
      continue
    }

    const rawName = segment.slice(0, separatorIndex).trim()
    const rawValue = segment.slice(separatorIndex + 1).trim()

    if (!rawName) {
      continue
    }

    cookies[safeDecodeURIComponent(rawName)] = safeDecodeURIComponent(rawValue)
  }

  return cookies
}

function getOnlineUsers(): SocketUser[] {
  return Array.from(onlineUsersMap.values(), (entry) => entry.user)
}

function addSocketPresence(socketId: string, user: SocketUser): void {
  const existing = onlineUsersMap.get(user.id)

  if (existing) {
    existing.user = user
    existing.socketIds.add(socketId)
    return
  }

  onlineUsersMap.set(user.id, {
    user,
    socketIds: new Set([socketId]),
  })
}

function removeSocketPresence(socketId: string, userId: string): boolean {
  const existing = onlineUsersMap.get(userId)

  if (!existing) {
    return false
  }

  existing.socketIds.delete(socketId)

  if (existing.socketIds.size === 0) {
    onlineUsersMap.delete(userId)
    return true
  }

  return false
}

function formatActivityMessage(
  type: ActivityType,
  actorName: string,
  taskTitle: string,
  status?: string
): string {
  switch (type) {
    case 'task_created':
      return `${actorName} created task "${taskTitle}"`
    case 'task_completed':
      return `${actorName} completed task "${taskTitle}"`
    case 'task_updated':
      return status
        ? `${actorName} updated task "${taskTitle}" (${status})`
        : `${actorName} updated task "${taskTitle}"`
    case 'task_deleted':
      return `${actorName} deleted task "${taskTitle}"`
  }
}

function getNotificationTitle(type: ActivityType): string {
  switch (type) {
    case 'task_created':
      return 'New task created'
    case 'task_completed':
      return 'Task completed'
    case 'task_updated':
      return 'Task updated'
    case 'task_deleted':
      return 'Task deleted'
  }
}

export function initSocketServer(httpServer: HttpServer): TypedSocketServer {
  const io: TypedSocketServer = new Server(httpServer, {
    cors: {
      origin: env.CLIENT_URL,
      credentials: true,
      methods: ['GET', 'POST'],
    },
  })

  // Authenticate every Socket.io handshake using the HttpOnly JWT cookie
  io.use(async (socket, next) => {
    try {
      const cookies = parseCookies(socket.handshake.headers.cookie)
      const token = cookies[getAuthCookieName()]

      if (!token) {
        next(new Error('Authentication required'))
        return
      }

      const payload = verifyToken(token)

      const user = await User.findById(payload.sub)
        .select('_id name role isActive')
        .lean()

      if (!user || !user.isActive) {
        next(new Error('Invalid or inactive account'))
        return
      }

      socket.data.user = {
        id: user._id.toString(),
        name: user.name,
        role: user.role,
      }

      next()
    } catch {
      next(new Error('Invalid or expired authentication token'))
    }
  })

  io.on('connection', async (socket) => {
    const user = socket.data.user

    if (!user) {
      socket.disconnect(true)
      return
    }

    await socket.join(WORKSPACE_ROOM)
    await socket.join(getUserRoom(user.id))

    addSocketPresence(socket.id, user)
    io.to(WORKSPACE_ROOM).emit('workspace:presence', getOnlineUsers())

    try {
      const [recentMessages, recentActivities] = await Promise.all([
        ChatMessage.find().sort({ createdAt: -1 }).limit(50).lean(),
        ActivityLog.find().sort({ createdAt: -1 }).limit(30).lean(),
      ])

      const messages: WorkspaceChatMessage[] = recentMessages
        .reverse()
        .map((msg) => ({
          id: msg._id.toString(),
          senderId: msg.senderId.toString(),
          senderName: msg.senderName,
          senderRole: msg.senderRole,
          content: msg.content,
          createdAt: (msg.createdAt ?? new Date()).toISOString(),
        }))

      const activities: WorkspaceActivityEvent[] = recentActivities.map(
        (activity) => ({
          id: activity._id.toString(),
          type: activity.type,
          taskId: activity.taskId,
          taskTitle: activity.taskTitle,
          status: activity.status,
          priority: activity.priority,
          actorId: activity.actorId.toString(),
          actorName: activity.actorName,
          message: activity.message,
          createdAt: (activity.createdAt ?? new Date()).toISOString(),
        })
      )

      socket.emit('workspace:history', {
        messages,
        activities,
        onlineUsers: getOnlineUsers(),
      })
    } catch (error) {
      console.error('Failed to load workspace socket history:', error)
    }

    socket.on('chat:send', async (payload, callback) => {
      try {
        const parsed = chatSendSchema.safeParse(payload)

        if (!parsed.success) {
          const errorMessage =
            parsed.error.issues[0]?.message ?? 'Invalid chat message'
          callback?.({ ok: false, error: errorMessage })
          return
        }

        const activeUser = await User.findById(user.id)
          .select('name role isActive')
          .lean()

        if (!activeUser || !activeUser.isActive) {
          callback?.({ ok: false, error: 'Account is inactive' })
          socket.disconnect(true)
          return
        }

        const savedMessage = await ChatMessage.create({
          senderId: user.id,
          senderName: activeUser.name,
          senderRole: activeUser.role,
          content: parsed.data.content,
        })

        const messageDto: WorkspaceChatMessage = {
          id: savedMessage._id.toString(),
          senderId: savedMessage.senderId.toString(),
          senderName: savedMessage.senderName,
          senderRole: savedMessage.senderRole,
          content: savedMessage.content,
          createdAt: (savedMessage.createdAt ?? new Date()).toISOString(),
        }

        io.to(WORKSPACE_ROOM).emit('chat:message', messageDto)

        const preview =
          messageDto.content.length > 80
            ? `${messageDto.content.slice(0, 77)}...`
            : messageDto.content

        const notification: WorkspaceNotification = {
          id: crypto.randomUUID(),
          category: 'chat',
          title: 'New workspace message',
          message: `${activeUser.name}: ${preview}`,
          actorId: user.id,
          actorName: activeUser.name,
          createdAt: messageDto.createdAt,
        }

        socket.to(WORKSPACE_ROOM).emit('notification:new', notification)

        callback?.({ ok: true, message: messageDto })
      } catch (error) {
        console.error('Failed to process chat message:', error)
        callback?.({ ok: false, error: 'Unable to send message' })
      }
    })

    socket.on('error', (error) => {
      console.error(`Socket error for user ${user.id}:`, error)
    })

    socket.on('disconnect', () => {
      const removed = removeSocketPresence(socket.id, user.id)
      if (removed) {
        io.to(WORKSPACE_ROOM).emit('workspace:presence', getOnlineUsers())
      }
    })
  })

  ioInstance = io
  return io
}

export async function emitTaskActivity(params: {
  type: ActivityType
  task: {
    id: string
    title: string
    status?: string | undefined
    priority?: string | undefined
  }
  actor: {
    id: string
    name: string
  }
}): Promise<void> {
  try {
    const message = formatActivityMessage(
      params.type,
      params.actor.name,
      params.task.title,
      params.task.status
    )

    const savedActivity = await ActivityLog.create({
      type: params.type,
      taskId: params.task.id,
      taskTitle: params.task.title,
      ...(params.task.status !== undefined
        ? { status: params.task.status }
        : {}),
      ...(params.task.priority !== undefined
        ? { priority: params.task.priority }
        : {}),
      actorId: params.actor.id,
      actorName: params.actor.name,
      message,
    })

    const createdAt = (savedActivity.createdAt ?? new Date()).toISOString()

    const activityDto: WorkspaceActivityEvent = {
      id: savedActivity._id.toString(),
      type: savedActivity.type,
      taskId: savedActivity.taskId,
      taskTitle: savedActivity.taskTitle,
      status: savedActivity.status,
      priority: savedActivity.priority,
      actorId: savedActivity.actorId.toString(),
      actorName: savedActivity.actorName,
      message: savedActivity.message,
      createdAt,
    }

    if (!ioInstance) {
      return
    }

    ioInstance.to(WORKSPACE_ROOM).emit('activity:new', activityDto)

    const notification: WorkspaceNotification = {
      id: crypto.randomUUID(),
      category: 'task',
      title: getNotificationTitle(params.type),
      message,
      actorId: params.actor.id,
      actorName: params.actor.name,
      taskId: params.task.id,
      createdAt,
    }

    ioInstance.to(WORKSPACE_ROOM).emit('notification:new', notification)
  } catch (error) {
    console.error('Failed to emit task activity event:', error)
  }
}

export function disconnectUserSockets(userId: string): void {
  if (!ioInstance) {
    return
  }

  ioInstance.in(getUserRoom(userId)).disconnectSockets(true)
}

export async function closeSocketServer(): Promise<void> {
  onlineUsersMap.clear()

  if (!ioInstance) {
    return
  }

  const currentIo = ioInstance
  ioInstance = null

  await new Promise<void>((resolve) => {
    currentIo.close(() => {
      resolve()
    })
  })
}
