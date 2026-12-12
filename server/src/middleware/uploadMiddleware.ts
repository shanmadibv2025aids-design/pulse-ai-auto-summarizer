import path from 'node:path'
import multer from 'multer'
import type { Request } from 'express'

const MAX_FILE_SIZE = 5 * 1024 * 1024
const MAX_DOCUMENT_SIZE = 10 * 1024 * 1024

const allowedMimeTypes = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]

const allowedDocumentExtensions = ['.pdf', '.docx', '.txt']

const allowedDocumentMimeTypes = [
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'text/plain',
  'application/octet-stream',
]

const storage = multer.memoryStorage()

const fileFilter: multer.Options['fileFilter'] = (
  _req: Request,
  file: Express.Multer.File,
  callback
) => {
  if (!allowedMimeTypes.includes(file.mimetype)) {
    const error = new Error(
      'Invalid file type. Only JPEG, PNG, WEBP, and GIF images are allowed.'
    )

    Object.assign(error, { status: 415 })

    callback(error)
    return
  }

  callback(null, true)
}

const documentFileFilter: multer.Options['fileFilter'] = (
  _req: Request,
  file: Express.Multer.File,
  callback
) => {
  const ext = path.extname(file.originalname).toLowerCase()

  if (
    !allowedDocumentExtensions.includes(ext) ||
    (file.mimetype && !allowedDocumentMimeTypes.includes(file.mimetype))
  ) {
    const error = new Error(
      'Invalid document type. Only PDF, DOCX, and TXT files are allowed.'
    )

    Object.assign(error, { status: 415 })

    callback(error)
    return
  }

  callback(null, true)
}

export const uploadImage = multer({
  storage,
  limits: {
    fileSize: MAX_FILE_SIZE,
    files: 1,
  },
  fileFilter,
})

export const uploadDocument = multer({
  storage,
  limits: {
    fileSize: MAX_DOCUMENT_SIZE,
    files: 1,
  },
  fileFilter: documentFileFilter,
})