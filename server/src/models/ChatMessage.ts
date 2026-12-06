import { Schema, model, Types } from 'mongoose'
import type { UserRole } from './User.js'

export interface IChatMessage {
  senderId: Types.ObjectId
  senderName: string
  senderRole: UserRole
  content: string
  createdAt?: Date
  updatedAt?: Date
}

const chatMessageSchema = new Schema<IChatMessage>(
  {
    senderId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    senderName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
    },
    senderRole: {
      type: String,
      enum: ['admin', 'member', 'manager'],
      required: true,
    },
    content: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 500,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
)

chatMessageSchema.index({ createdAt: -1 })

export const ChatMessage = model<IChatMessage>('ChatMessage', chatMessageSchema)
