import mongoose from 'mongoose'
import request from 'supertest'

import { createMongooseQueryMock } from './helpers/mockMongooseQuery'

jest.mock('../src/models/User.js', () => ({
  User: {
    find: jest.fn(),
    findById: jest.fn(),
    findByIdAndUpdate: jest.fn(),
    findByIdAndDelete: jest.fn(),
  },
}))

jest.mock('../src/services/socketService.js', () => ({
  emitTaskActivity: jest.fn().mockResolvedValue(undefined),
  disconnectUserSockets: jest.fn(),
}))

import app from '../src/app.js'
import { User } from '../src/models/User.js'
import { generateToken, getAuthCookieName } from '../src/services/authService.js'
import { disconnectUserSockets } from '../src/services/socketService.js'

const mockedUser = User as unknown as {
  find: jest.Mock
  findById: jest.Mock
  findByIdAndUpdate: jest.Mock
  findByIdAndDelete: jest.Mock
}

const mockedDisconnectUserSockets = disconnectUserSockets as jest.Mock

describe('User Management CRUD Routes (/api/users)', () => {
  const memberId = new mongoose.Types.ObjectId()
  const adminId = new mongoose.Types.ObjectId()

  const memberUser = {
    _id: memberId,
    name: 'Regular Member',
    email: 'member@example.com',
    role: 'member' as const,
    isActive: true,
  }

  const adminUser = {
    _id: adminId,
    name: 'Workspace Admin',
    email: 'admin@example.com',
    role: 'admin' as const,
    isActive: true,
  }

  const memberCookie = `${getAuthCookieName()}=${generateToken(memberId.toString())}`
  const adminCookie = `${getAuthCookieName()}=${generateToken(adminId.toString())}`

  beforeEach(() => {
    jest.clearAllMocks()
  })

  describe('Role-based authorization', () => {
    it('returns 401 when unauthenticated', async () => {
      const response = await request(app).get('/api/users')

      expect(response.status).toBe(401)
      expect(response.body).toEqual({
        success: false,
        message: 'Authentication required',
      })
    })

    it('returns 403 when an authenticated non-admin accesses /api/users', async () => {
      mockedUser.findById.mockReturnValue(createMongooseQueryMock(memberUser))

      const response = await request(app)
        .get('/api/users')
        .set('Cookie', memberCookie)

      expect(response.status).toBe(403)
      expect(response.body).toEqual({
        success: false,
        message: 'Administrator access required',
      })
    })
  })

  describe('READ - GET /api/users & GET /api/users/:id', () => {
    it('lists all users for an administrator (200)', async () => {
      const users = [
        {
          _id: adminId.toString(),
          name: adminUser.name,
          email: adminUser.email,
          role: 'admin',
          isActive: true,
        },
        {
          _id: memberId.toString(),
          name: memberUser.name,
          email: memberUser.email,
          role: 'member',
          isActive: true,
        },
      ]

      mockedUser.findById.mockReturnValue(createMongooseQueryMock(adminUser))
      mockedUser.find.mockReturnValue(createMongooseQueryMock(users))

      const response = await request(app)
        .get('/api/users')
        .set('Cookie', adminCookie)

      expect(response.status).toBe(200)
      expect(response.body).toEqual({
        success: true,
        count: 2,
        data: users,
      })
    })

    it('retrieves a single user by valid ID (200)', async () => {
      mockedUser.findById
        .mockReturnValueOnce(createMongooseQueryMock(adminUser))
        .mockReturnValueOnce(
          createMongooseQueryMock({
            _id: memberId.toString(),
            name: memberUser.name,
            email: memberUser.email,
            role: 'member',
            isActive: true,
          })
        )

      const response = await request(app)
        .get(`/api/users/${memberId.toString()}`)
        .set('Cookie', adminCookie)

      expect(response.status).toBe(200)
      expect(response.body.success).toBe(true)
      expect(response.body.data._id).toBe(memberId.toString())
    })

    it('returns 404 when the requested user is not found', async () => {
      const missingId = new mongoose.Types.ObjectId().toString()

      mockedUser.findById
        .mockReturnValueOnce(createMongooseQueryMock(adminUser))
        .mockReturnValueOnce(createMongooseQueryMock(null))

      const response = await request(app)
        .get(`/api/users/${missingId}`)
        .set('Cookie', adminCookie)

      expect(response.status).toBe(404)
      expect(response.body).toEqual({
        success: false,
        message: 'User not found',
      })
    })
  })

  describe('UPDATE - PATCH /api/users/:id', () => {
    it('updates a user successfully for an admin (200)', async () => {
      mockedUser.findById.mockReturnValue(createMongooseQueryMock(adminUser))
      mockedUser.findByIdAndUpdate.mockReturnValue(
        createMongooseQueryMock({
          _id: memberId,
          name: 'Updated Member',
          email: 'updated@example.com',
          role: 'member',
          isActive: true,
        })
      )

      const response = await request(app)
        .patch(`/api/users/${memberId.toString()}`)
        .set('Cookie', adminCookie)
        .send({
          name: 'Updated Member',
          email: 'updated@example.com',
        })

      expect(response.status).toBe(200)
      expect(response.body.success).toBe(true)
      expect(response.body.message).toBe('User updated successfully')
      expect(response.body.data.name).toBe('Updated Member')
      expect(mockedDisconnectUserSockets).not.toHaveBeenCalled()
    })

    it('returns 400 when PATCH body fails validation', async () => {
      mockedUser.findById.mockReturnValue(createMongooseQueryMock(adminUser))

      const response = await request(app)
        .patch(`/api/users/${memberId.toString()}`)
        .set('Cookie', adminCookie)
        .send({})

      expect(response.status).toBe(400)
      expect(response.body.success).toBe(false)
      expect(response.body.message).toBe('Request validation failed')
    })
  })

  describe('DELETE - DELETE /api/users/:id', () => {
    it('deletes a non-self user and disconnects their sockets (200)', async () => {
      mockedUser.findById.mockReturnValue(createMongooseQueryMock(adminUser))
      mockedUser.findByIdAndDelete.mockResolvedValue({
        _id: memberId,
        name: memberUser.name,
        email: memberUser.email,
      })

      const response = await request(app)
        .delete(`/api/users/${memberId.toString()}`)
        .set('Cookie', adminCookie)

      expect(response.status).toBe(200)
      expect(response.body).toEqual({
        success: true,
        message: 'User deleted successfully',
      })
      expect(mockedDisconnectUserSockets).toHaveBeenCalledWith(memberId.toString())
    })

    it('prevents an administrator from deleting their own account (400)', async () => {
      mockedUser.findById.mockReturnValue(createMongooseQueryMock(adminUser))

      const response = await request(app)
        .delete(`/api/users/${adminId.toString()}`)
        .set('Cookie', adminCookie)

      expect(response.status).toBe(400)
      expect(response.body).toEqual({
        success: false,
        message: 'You cannot delete your own administrator account',
      })
      expect(mockedUser.findByIdAndDelete).not.toHaveBeenCalled()
    })
  })
})
