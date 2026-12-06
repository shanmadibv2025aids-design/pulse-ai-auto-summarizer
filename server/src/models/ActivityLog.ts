import { Schema, model, Types } from 'mongoose'
import type { ActivityType } from '../types/socket.js'

export interface IActivityLog {
  type: ActivityType
  taskId: string
  taskTitle: string
  status?: string
  priority?: string
  actorId: Types.ObjectId
  actorName: string
  message: string
  createdAt?: Date
  updatedAt?: Date
}

const activityLogSchema = new Schema<IActivityLog>(
  {
    type: {
      type: String,
      enum: ['task_created', 'task_updated', 'task_completed', 'task_deleted'],
      required: true,
    },
    taskId: {
      type: String,
      required: true,
    },
    taskTitle: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    status: {
      type: String,
      trim: true,
      maxlength: 40,
    },
    priority: {
      type: String,
      trim: true,
      maxlength: 40,
    },
    actorId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    actorName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
    },
    message: {
      type: String,
      required: true,
      trim: true,
      maxlength: 250,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
)

activityLogSchema.index({ createdAt: -1 })

export const ActivityLog = model<IActivityLog>('ActivityLog', activityLogSchema)
