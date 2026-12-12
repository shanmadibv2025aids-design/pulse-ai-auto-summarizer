import { rateLimit } from 'express-rate-limit'

export const documentAiRateLimitMiddleware = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => {
    return req.user?._id.toString() ?? 'unauthenticated'
  },
  handler: (_req, res) => {
    res.status(429).json({
      success: false,
      message:
        'Document Q&A rate limit reached. You can try again after 15 minutes.',
    })
  },
})
