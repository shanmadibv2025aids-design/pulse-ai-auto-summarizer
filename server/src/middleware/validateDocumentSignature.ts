import path from 'node:path'
import type { RequestHandler } from 'express'
import { fileTypeFromBuffer } from 'file-type'

const docxMime =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document'

export const validateDocumentSignature: RequestHandler = async (
  req,
  _res,
  next
) => {
  try {
    if (!req.file) {
      next()
      return
    }

    const ext = path.extname(req.file.originalname).toLowerCase()
    const detectedType = await fileTypeFromBuffer(req.file.buffer)

    if (ext === '.pdf') {
      if (detectedType?.mime !== 'application/pdf') {
        const error = Object.assign(
          new Error('Invalid PDF file content. Upload a genuine PDF document.'),
          { status: 415 }
        )
        next(error)
        return
      }
      req.file.mimetype = 'application/pdf'
      next()
      return
    }

    if (ext === '.docx') {
      const isZipOrDocx =
        detectedType?.mime === docxMime || detectedType?.mime === 'application/zip'
      const hasWordDocumentXml = req.file.buffer.includes('word/document.xml')

      if (!isZipOrDocx || !hasWordDocumentXml) {
        const error = Object.assign(
          new Error(
            'Invalid DOCX file content. Upload a genuine Microsoft Word (.docx) document.'
          ),
          { status: 415 }
        )
        next(error)
        return
      }

      req.file.mimetype = docxMime
      next()
      return
    }

    if (ext === '.txt') {
      const hasNullByte = req.file.buffer.includes(0)

      if (detectedType || hasNullByte) {
        const error = Object.assign(
          new Error('Invalid TXT file content. Upload a plain UTF-8 text file.'),
          { status: 415 }
        )
        next(error)
        return
      }

      req.file.mimetype = 'text/plain'
      next()
      return
    }

    const error = Object.assign(
      new Error('Unsupported document type. Only PDF, DOCX, and TXT files are allowed.'),
      { status: 415 }
    )
    next(error)
  } catch (error) {
    next(error)
  }
}
