import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import mongoose from 'mongoose'
import request from 'supertest'

import { createMongooseQueryMock } from './helpers/mockMongooseQuery'

jest.mock('../src/models/User.js', () => ({
  User: {
    findOne: jest.fn(),
    findById: jest.fn(),
    create: jest.fn(),
  },
}))

jest.mock('../src/services/socketService.js', () => ({
  emitTaskActivity: jest.fn().mockResolvedValue(undefined),
  disconnectUserSockets: jest.fn(),
}))

import app from '../src/app.js'
import { env } from '../src/config/env.js'
import { User } from '../src/models/User.js'
import { generateToken, getAuthCookieName } from '../src/services/authService.js'

const mockedUser = User as unknown as {
  findOne: jest.Mock
  findById: jest.Mock
  create: jest.Mock
}

describe('Authentication Routes (/api/auth)', () => {
  const validPassword = 'PulseWorks!2026Strong'

  beforeEach(() => {
    jest.clearAllMocks()
  })

  describe('POST /api/auth/register', () => {
    it('registers a new member, sets an HttpOnly JWT cookie, and returns 201', async () => {
      const userId = new mongoose.Types.ObjectId()

      mockedUser.findOne.mockResolvedValue(null)
      mockedUser.create.mockImplementation(async (doc) => ({
        _id: userId,
        name: doc.name,
        email: doc.email,
        role: doc.role,
        isActive: doc.isActive,
      }))

      const response = await request(app)
        .post('/api/auth/register')
        .send({
          name: 'Alice Johnson',
          email: 'Alice.Johnson@Example.com',
          password: validPassword,
        })

      expect(response.status).toBe(201)
      expect(response.body).toEqual({
        success: true,
        message: 'Registration successful',
        data: {
          user: {
            id: userId.toString(),
            name: 'Alice Johnson',
            email: 'alice.johnson@example.com',
            role: 'member',
          },
        },
      })

      expect(mockedUser.findOne).toHaveBeenCalledWith({
        email: 'alice.johnson@example.com',
      })
      expect(mockedUser.create).toHaveBeenCalledTimes(1)

      const createdPayload = mockedUser.create.mock.calls[0][0] as {
        passwordHash: string
        role: string
      }
      expect(createdPayload.role).toBe('member')
      expect(createdPayload.passwordHash).not.toBe(validPassword)
      expect(await bcrypt.compare(validPassword, createdPayload.passwordHash)).toBe(true)

      const setCookie = response.headers['set-cookie']
      expect(setCookie).toBeDefined()
      expect(setCookie?.[0]).toContain(`${getAuthCookieName()}=`)
      expect(setCookie?.[0]).toContain('HttpOnly')
    })

    it('returns 409 when an account with the email already exists', async () => {
      mockedUser.findOne.mockResolvedValue({
        _id: new mongoose.Types.ObjectId(),
        email: 'existing@example.com',
      })

      const response = await request(app)
        .post('/api/auth/register')
        .send({
          name: 'Existing User',
          email: 'existing@example.com',
          password: validPassword,
        })

      expect(response.status).toBe(409)
      expect(response.body).toEqual({
        success: false,
        message: 'An account with this email already exists',
      })
      expect(mockedUser.create).not.toHaveBeenCalled()
    })

    it('returns 400 when registration validation fails', async () => {
      const response = await request(app)
        .post('/api/auth/register')
        .send({
          name: 'A',
          email: 'not-an-email',
          password: 'weak',
        })

      expect(response.status).toBe(400)
      expect(response.body.success).toBe(false)
      expect(response.body.message).toBe('Request validation failed')
      expect(Array.isArray(response.body.errors)).toBe(true)
      expect(mockedUser.findOne).not.toHaveBeenCalled()
    })
  })

  describe('POST /api/auth/login', () => {
    it('logs in an active user with valid credentials and sets the auth cookie', async () => {
      const userId = new mongoose.Types.ObjectId()
      const passwordHash = await bcrypt.hash(validPassword, 10)

      mockedUser.findOne.mockReturnValue(
        createMongooseQueryMock({
          _id: userId,
          name: 'Bob Member',
          email: 'bob@example.com',
          passwordHash,
          role: 'member',
          isActive: true,
        })
      )

      const response = await request(app)
        .post('/api/auth/login')
        .send({
          email: 'BOB@example.com',
          password: validPassword,
        })

      expect(response.status).toBe(200)
      expect(response.body).toEqual({
        success: true,
        message: 'Login successful',
        data: {
          user: {
            id: userId.toString(),
            name: 'Bob Member',
            email: 'bob@example.com',
            role: 'member',
          },
        },
      })

      const setCookie = response.headers['set-cookie']
      expect(setCookie).toBeDefined()
      expect(setCookie?.[0]).toContain(`${getAuthCookieName()}=`)
      expect(setCookie?.[0]).toContain('HttpOnly')
    })

    it('returns 401 for a non-existent account', async () => {
      mockedUser.findOne.mockReturnValue(createMongooseQueryMock(null))

      const response = await request(app)
        .post('/api/auth/login')
        .send({
          email: 'missing@example.com',
          password: validPassword,
        })

      expect(response.status).toBe(401)
      expect(response.body).toEqual({
        success: false,
        message: 'Invalid email or password',
      })
    })

    it('returns 401 when the password is incorrect', async () => {
      const passwordHash = await bcrypt.hash(validPassword, 10)

      mockedUser.findOne.mockReturnValue(
        createMongooseQueryMock({
          _id: new mongoose.Types.ObjectId(),
          name: 'Bob Member',
          email: 'bob@example.com',
          passwordHash,
          role: 'member',
          isActive: true,
        })
      )

      const response = await request(app)
        .post('/api/auth/login')
        .send({
          email: 'bob@example.com',
          password: 'WrongPassword!123',
        })

      expect(response.status).toBe(401)
      expect(response.body).toEqual({
        success: false,
        message: 'Invalid email or password',
      })
    })

    it('returns 401 when the account is inactive', async () => {
      const passwordHash = await bcrypt.hash(validPassword, 10)

      mockedUser.findOne.mockReturnValue(
        createMongooseQueryMock({
          _id: new mongoose.Types.ObjectId(),
          name: 'Inactive User',
          email: 'inactive@example.com',
          passwordHash,
          role: 'member',
          isActive: false,
        })
      )

      const response = await request(app)
        .post('/api/auth/login')
        .send({
          email: 'inactive@example.com',
          password: validPassword,
        })

      expect(response.status).toBe(401)
      expect(response.body).toEqual({
        success: false,
        message: 'Invalid email or password',
      })
    })
  })

  describe('POST /api/auth/logout', () => {
    it('clears the authentication cookie and returns 200', async () => {
      const response = await request(app).post('/api/auth/logout')

      expect(response.status).toBe(200)
      expect(response.body).toEqual({
        success: true,
        message: 'Logout successful',
      })

      const setCookie = response.headers['set-cookie']
      expect(setCookie).toBeDefined()
      expect(setCookie?.[0]).toContain(`${getAuthCookieName()}=;`)
    })
  })

  describe('Protected Route Authorization (GET /api/auth/me)', () => {
    it('returns 401 when no authentication cookie is provided', async () => {
      const response = await request(app).get('/api/auth/me')

      expect(response.status).toBe(401)
      expect(response.body).toEqual({
        success: false,
        message: 'Authentication required',
      })
    })

    it('returns 401 when the JWT token is malformed or signed with an invalid secret', async () => {
      const badToken = jwt.sign({ sub: '123' }, 'wrong-secret')

      const response = await request(app)
        .get('/api/auth/me')
        .set('Cookie', `${getAuthCookieName()}=${badToken}`)

      expect(response.status).toBe(401)
      expect(response.body).toEqual({
        success: false,
        message: 'Invalid or expired authentication token',
      })
    })

    it('returns 401 when the JWT token is expired', async () => {
      const expiredToken = jwt.sign(
        { sub: new mongoose.Types.ObjectId().toString() },
        env.JWT_SECRET,
        { expiresIn: -10 }
      )

      const response = await request(app)
        .get('/api/auth/me')
        .set('Cookie', `${getAuthCookieName()}=${expiredToken}`)

      expect(response.status).toBe(401)
      expect(response.body).toEqual({
        success: false,
        message: 'Invalid or expired authentication token',
      })
    })

    it('returns 401 when the token user is inactive or missing', async () => {
      const userId = new mongoose.Types.ObjectId()
      const token = generateToken(userId.toString())

      mockedUser.findById.mockReturnValue(
        createMongooseQueryMock({
          _id: userId,
          name: 'Suspended Member',
          email: 'suspended@example.com',
          role: 'member',
          isActive: false,
        })
      )

      const response = await request(app)
        .get('/api/auth/me')
        .set('Cookie', `${getAuthCookieName()}=${token}`)

      expect(response.status).toBe(401)
      expect(response.body).toEqual({
        success: false,
        message: 'Invalid or inactive account',
      })
    })

    it('returns 200 and the current user when authenticated with a valid cookie', async () => {
      const userId = new mongoose.Types.ObjectId()
      const token = generateToken(userId.toString())

      mockedUser.findById.mockReturnValue(
        createMongooseQueryMock({
          _id: userId,
          name: 'Active Member',
          email: 'active@example.com',
          role: 'member',
          isActive: true,
        })
      )

      const response = await request(app)
        .get('/api/auth/me')
        .set('Cookie', `${getAuthCookieName()}=${token}`)

      expect(response.status).toBe(200)
      expect(response.body).toEqual({
        success: true,
        data: {
          user: {
            id: userId.toString(),
            name: 'Active Member',
            email: 'active@example.com',
            role: 'member',
          },
        },
      })
    })
  })
})
