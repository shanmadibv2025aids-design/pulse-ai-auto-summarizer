import { Router } from 'express'

import { authenticate } from '../middleware/authMiddleware.js'
import { uploadDocument } from '../middleware/uploadMiddleware.js'
import { validateDocumentSignature } from '../middleware/validateDocumentSignature.js'
import { validateBody } from '../middleware/validateRequest.js'
import { documentAiRateLimitMiddleware } from '../middleware/documentAiRateLimitMiddleware.js'
import { askDocumentQuestionSchema } from '../schemas/documentSchema.js'
import {
  uploadDocumentFile,
  listDocuments,
  deleteDocument,
  getDocumentChatHistory,
  clearDocumentChatHistory,
  askDocumentQuestion,
} from '../controllers/documentController.js'

const router = Router()

router.use(authenticate)

router.get('/', listDocuments)

router.post(
  '/upload',
  uploadDocument.single('file'),
  validateDocumentSignature,
  uploadDocumentFile
)

router.get('/chat', getDocumentChatHistory)
router.delete('/chat', clearDocumentChatHistory)

router.post(
  '/ask',
  documentAiRateLimitMiddleware,
  validateBody(askDocumentQuestionSchema),
  askDocumentQuestion
)

router.delete('/:id', deleteDocument)

export default router
