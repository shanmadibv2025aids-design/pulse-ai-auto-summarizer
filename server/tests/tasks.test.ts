import mongoose from 'mongoose'
import request from 'supertest'

import { createMongooseQueryMock } from './helpers/mockMongooseQuery'

jest.mock('../src/models/User.js', () => ({
  User: {
    findById: jest.fn(),
    exists: jest.fn(),
  },
}))

jest.mock('../src/models/Task.js', () => ({
  Task: {
    create: jest.fn(),
    find: jest.fn(),
    findOne: jest.fn(),
    findOneAndUpdate: jest.fn(),
    findOneAndDelete: jest.fn(),
  },
}))

jest.mock('../src/services/socketService.js', () => ({
  emitTaskActivity: jest.fn().mockResolvedValue(undefined),
  disconnectUserSockets: jest.fn(),
}))

import app from '../src/app.js'
import { Task } from '../src/models/Task.js'
import { User } from '../src/models/User.js'
import { generateToken, getAuthCookieName } from '../src/services/authService.js'
import { emitTaskActivity } from '../src/services/socketService.js'

const mockedUser = User as unknown as {
  findById: jest.Mock
  exists: jest.Mock
}

const mockedTask = Task as unknown as {
  create: jest.Mock
  find: jest.Mock
  findOne: jest.Mock
  findOneAndUpdate: jest.Mock
  findOneAndDelete: jest.Mock
}

const mockedEmitTaskActivity = emitTaskActivity as jest.Mock

describe('Task CRUD Routes (/api/tasks)', () => {
  const memberId = new mongoose.Types.ObjectId()
  const adminId = new mongoose.Types.ObjectId()

  const memberUser = {
    _id: memberId,
    name: 'Member One',
    email: 'member@example.com',
    role: 'member' as const,
    isActive: true,
  }

  const adminUser = {
    _id: adminId,
    name: 'Admin One',
    email: 'admin@example.com',
    role: 'admin' as const,
    isActive: true,
  }

  const memberCookie = `${getAuthCookieName()}=${generateToken(memberId.toString())}`
  const adminCookie = `${getAuthCookieName()}=${generateToken(adminId.toString())}`

  beforeEach(() => {
    jest.clearAllMocks()
  })

  describe('Authorization guard', () => {
    it('rejects unauthenticated requests to /api/tasks with 401', async () => {
      const taskId = new mongoose.Types.ObjectId().toString()

      const [listRes, createRes, getRes, patchRes, deleteRes] = await Promise.all([
        request(app).get('/api/tasks'),
        request(app).post('/api/tasks').send({ title: 'Test Task', dueDate: '2026-12-20' }),
        request(app).get(`/api/tasks/${taskId}`),
        request(app).patch(`/api/tasks/${taskId}`).send({ title: 'Updated' }),
        request(app).delete(`/api/tasks/${taskId}`),
      ])

      expect(listRes.status).toBe(401)
      expect(createRes.status).toBe(401)
      expect(getRes.status).toBe(401)
      expect(patchRes.status).toBe(401)
      expect(deleteRes.status).toBe(401)
    })
  })

  describe('CREATE - POST /api/tasks', () => {
    it('creates a task for an authenticated member and emits task_created activity', async () => {
      const taskId = new mongoose.Types.ObjectId()
      const createdAt = new Date('2026-12-07T10:00:00.000Z')

      mockedUser.findById.mockReturnValue(createMongooseQueryMock(memberUser))
      mockedTask.create.mockResolvedValue({
        _id: taskId,
        title: 'Write API tests',
        description: 'Cover auth and CRUD routes',
        priority: 'High',
        status: 'Todo',
        dueDate: new Date('2026-12-20T00:00:00.000Z'),
        assigneeName: '',
        assignedTo: null,
        createdBy: memberId,
        createdAt,
      })

      const response = await request(app)
        .post('/api/tasks')
        .set('Cookie', memberCookie)
        .send({
          title: 'Write API tests',
          description: 'Cover auth and CRUD routes',
          priority: 'High',
          status: 'Todo',
          dueDate: '2026-12-20',
        })

      expect(response.status).toBe(201)
      expect(response.body.success).toBe(true)
      expect(response.body.message).toBe('Task created successfully')
      expect(response.body.data._id).toBe(taskId.toString())
      expect(mockedTask.create).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Write API tests',
          priority: 'High',
          status: 'Todo',
          createdBy: memberId,
          assignedTo: null,
        })
      )
      expect(mockedEmitTaskActivity).toHaveBeenCalledWith({
        type: 'task_created',
        task: {
          id: taskId.toString(),
          title: 'Write API tests',
          status: 'Todo',
          priority: 'High',
        },
        actor: {
          id: memberId.toString(),
          name: memberUser.name,
        },
      })
    })

    it('forbids a member from assigning a task to another user (403)', async () => {
      mockedUser.findById.mockReturnValue(createMongooseQueryMock(memberUser))

      const response = await request(app)
        .post('/api/tasks')
        .set('Cookie', memberCookie)
        .send({
          title: 'Assigned task',
          dueDate: '2026-12-20',
          assignedTo: new mongoose.Types.ObjectId().toString(),
        })

      expect(response.status).toBe(403)
      expect(response.body).toEqual({
        success: false,
        message: 'Only administrators can assign tasks',
      })
      expect(mockedTask.create).not.toHaveBeenCalled()
    })

    it('allows an admin to create a task assigned to an active user (201)', async () => {
      const assigneeId = new mongoose.Types.ObjectId()
      const taskId = new mongoose.Types.ObjectId()

      mockedUser.findById.mockReturnValue(createMongooseQueryMock(adminUser))
      mockedUser.exists.mockResolvedValue({ _id: assigneeId })
      mockedTask.create.mockResolvedValue({
        _id: taskId,
        title: 'Admin assigned task',
        description: '',
        priority: 'Medium',
        status: 'Todo',
        dueDate: new Date('2026-12-22T00:00:00.000Z'),
        assigneeName: 'Member One',
        assignedTo: assigneeId,
        createdBy: adminId,
      })

      const response = await request(app)
        .post('/api/tasks')
        .set('Cookie', adminCookie)
        .send({
          title: 'Admin assigned task',
          dueDate: '2026-12-22',
          assignedTo: assigneeId.toString(),
          assigneeName: 'Member One',
        })

      expect(response.status).toBe(201)
      expect(mockedUser.exists).toHaveBeenCalledWith({
        _id: assigneeId.toString(),
        isActive: true,
      })
      expect(mockedTask.create).toHaveBeenCalledTimes(1)
    })

    it('returns 400 when admin assigns a task to a non-existent or inactive user', async () => {
      mockedUser.findById.mockReturnValue(createMongooseQueryMock(adminUser))
      mockedUser.exists.mockResolvedValue(null)

      const response = await request(app)
        .post('/api/tasks')
        .set('Cookie', adminCookie)
        .send({
          title: 'Task for missing user',
          dueDate: '2026-12-22',
          assignedTo: new mongoose.Types.ObjectId().toString(),
        })

      expect(response.status).toBe(400)
      expect(response.body).toEqual({
        success: false,
        message: 'Assigned user does not exist or is inactive',
      })
      expect(mockedTask.create).not.toHaveBeenCalled()
    })

    it('returns 400 when task payload fails validation', async () => {
      mockedUser.findById.mockReturnValue(createMongooseQueryMock(memberUser))

      const response = await request(app)
        .post('/api/tasks')
        .set('Cookie', memberCookie)
        .send({
          title: 'Hi',
          dueDate: 'invalid-date',
        })

      expect(response.status).toBe(400)
      expect(response.body.success).toBe(false)
      expect(response.body.message).toBe('Request validation failed')
    })
  })

  describe('READ - GET /api/tasks & GET /api/tasks/:id', () => {
    it('lists only accessible tasks for a member (200)', async () => {
      const task = {
        _id: new mongoose.Types.ObjectId().toString(),
        title: 'Member Task',
        status: 'Todo',
        priority: 'Medium',
      }

      mockedUser.findById.mockReturnValue(createMongooseQueryMock(memberUser))
      mockedTask.find.mockReturnValue(createMongooseQueryMock([task]))

      const response = await request(app)
        .get('/api/tasks')
        .set('Cookie', memberCookie)

      expect(response.status).toBe(200)
      expect(response.body).toEqual({
        success: true,
        count: 1,
        data: [task],
      })
      expect(mockedTask.find).toHaveBeenCalledWith({
        $or: [{ createdBy: memberId }, { assignedTo: memberId }],
      })
    })

    it('lists all tasks without ownership filter for an admin (200)', async () => {
      mockedUser.findById.mockReturnValue(createMongooseQueryMock(adminUser))
      mockedTask.find.mockReturnValue(createMongooseQueryMock([]))

      const response = await request(app)
        .get('/api/tasks')
        .set('Cookie', adminCookie)

      expect(response.status).toBe(200)
      expect(response.body).toEqual({
        success: true,
        count: 0,
        data: [],
      })
      expect(mockedTask.find).toHaveBeenCalledWith({})
    })

    it('returns a single task by valid ID (200)', async () => {
      const taskId = new mongoose.Types.ObjectId()
      const task = {
        _id: taskId.toString(),
        title: 'Single Task',
        status: 'In Progress',
        priority: 'High',
      }

      mockedUser.findById.mockReturnValue(createMongooseQueryMock(memberUser))
      mockedTask.findOne.mockReturnValue(createMongooseQueryMock(task))

      const response = await request(app)
        .get(`/api/tasks/${taskId.toString()}`)
        .set('Cookie', memberCookie)

      expect(response.status).toBe(200)
      expect(response.body).toEqual({
        success: true,
        data: task,
      })
    })

    it('returns 400 when fetching a task with an invalid ObjectId', async () => {
      mockedUser.findById.mockReturnValue(createMongooseQueryMock(memberUser))

      const response = await request(app)
        .get('/api/tasks/not-a-valid-id')
        .set('Cookie', memberCookie)

      expect(response.status).toBe(400)
      expect(response.body).toEqual({
        success: false,
        message: 'Invalid task ID',
      })
    })

    it('returns 404 when the requested task is not found or inaccessible', async () => {
      const taskId = new mongoose.Types.ObjectId().toString()

      mockedUser.findById.mockReturnValue(createMongooseQueryMock(memberUser))
      mockedTask.findOne.mockReturnValue(createMongooseQueryMock(null))

      const response = await request(app)
        .get(`/api/tasks/${taskId}`)
        .set('Cookie', memberCookie)

      expect(response.status).toBe(404)
      expect(response.body).toEqual({
        success: false,
        message: 'Task not found',
      })
    })
  })

  describe('UPDATE - PATCH /api/tasks/:id', () => {
    it('updates a task and emits task_completed when transitioned to Completed', async () => {
      const taskId = new mongoose.Types.ObjectId()
      const updatedTask = {
        _id: taskId,
        title: 'Finish Jest suite',
        status: 'Completed',
        priority: 'High',
      }

      mockedUser.findById.mockReturnValue(createMongooseQueryMock(memberUser))
      mockedTask.findOne.mockReturnValue(
        createMongooseQueryMock({ _id: taskId, status: 'In Progress' })
      )
      mockedTask.findOneAndUpdate.mockResolvedValue(updatedTask)

      const response = await request(app)
        .patch(`/api/tasks/${taskId.toString()}`)
        .set('Cookie', memberCookie)
        .send({ status: 'Completed' })

      expect(response.status).toBe(200)
      expect(response.body.success).toBe(true)
      expect(response.body.message).toBe('Task updated successfully')
      expect(response.body.data.status).toBe('Completed')
      expect(mockedEmitTaskActivity).toHaveBeenCalledWith({
        type: 'task_completed',
        task: {
          id: taskId.toString(),
          title: 'Finish Jest suite',
          status: 'Completed',
          priority: 'High',
        },
        actor: {
          id: memberId.toString(),
          name: memberUser.name,
        },
      })
    })

    it('forbids a member from reassigning a task via PATCH (403)', async () => {
      const taskId = new mongoose.Types.ObjectId().toString()

      mockedUser.findById.mockReturnValue(createMongooseQueryMock(memberUser))

      const response = await request(app)
        .patch(`/api/tasks/${taskId}`)
        .set('Cookie', memberCookie)
        .send({
          assignedTo: new mongoose.Types.ObjectId().toString(),
        })

      expect(response.status).toBe(403)
      expect(response.body).toEqual({
        success: false,
        message: 'Only administrators can assign tasks',
      })
      expect(mockedTask.findOneAndUpdate).not.toHaveBeenCalled()
    })

    it('returns 400 when PATCH body is empty', async () => {
      const taskId = new mongoose.Types.ObjectId().toString()

      mockedUser.findById.mockReturnValue(createMongooseQueryMock(memberUser))

      const response = await request(app)
        .patch(`/api/tasks/${taskId}`)
        .set('Cookie', memberCookie)
        .send({})

      expect(response.status).toBe(400)
      expect(response.body.success).toBe(false)
      expect(response.body.message).toBe('Request validation failed')
    })

    it('returns 404 when updating a non-existent task', async () => {
      const taskId = new mongoose.Types.ObjectId().toString()

      mockedUser.findById.mockReturnValue(createMongooseQueryMock(memberUser))
      mockedTask.findOne.mockReturnValue(createMongooseQueryMock(null))

      const response = await request(app)
        .patch(`/api/tasks/${taskId}`)
        .set('Cookie', memberCookie)
        .send({ title: 'Updated Title' })

      expect(response.status).toBe(404)
      expect(response.body).toEqual({
        success: false,
        message: 'Task not found',
      })
    })
  })

  describe('DELETE - DELETE /api/tasks/:id', () => {
    it('deletes an accessible task and emits task_deleted activity (200)', async () => {
      const taskId = new mongoose.Types.ObjectId()

      mockedUser.findById.mockReturnValue(createMongooseQueryMock(memberUser))
      mockedTask.findOneAndDelete.mockResolvedValue({
        _id: taskId,
        title: 'Obsolete Task',
        status: 'Todo',
        priority: 'Low',
      })

      const response = await request(app)
        .delete(`/api/tasks/${taskId.toString()}`)
        .set('Cookie', memberCookie)

      expect(response.status).toBe(200)
      expect(response.body).toEqual({
        success: true,
        message: 'Task deleted successfully',
      })
      expect(mockedEmitTaskActivity).toHaveBeenCalledWith({
        type: 'task_deleted',
        task: {
          id: taskId.toString(),
          title: 'Obsolete Task',
          status: 'Todo',
          priority: 'Low',
        },
        actor: {
          id: memberId.toString(),
          name: memberUser.name,
        },
      })
    })

    it('returns 400 when deleting with an invalid task ID', async () => {
      mockedUser.findById.mockReturnValue(createMongooseQueryMock(memberUser))

      const response = await request(app)
        .delete('/api/tasks/invalid-id')
        .set('Cookie', memberCookie)

      expect(response.status).toBe(400)
      expect(response.body).toEqual({
        success: false,
        message: 'Invalid task ID',
      })
    })

    it('returns 404 when the task to delete is not found', async () => {
      const taskId = new mongoose.Types.ObjectId().toString()

      mockedUser.findById.mockReturnValue(createMongooseQueryMock(memberUser))
      mockedTask.findOneAndDelete.mockResolvedValue(null)

      const response = await request(app)
        .delete(`/api/tasks/${taskId}`)
        .set('Cookie', memberCookie)

      expect(response.status).toBe(404)
      expect(response.body).toEqual({
        success: false,
        message: 'Task not found',
      })
    })
  })
})
