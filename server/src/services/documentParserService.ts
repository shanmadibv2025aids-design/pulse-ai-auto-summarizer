import mammoth from 'mammoth'
import pdfParse from 'pdf-parse'

import type { DocumentExtension } from '../models/WorkspaceDocument.js'

const MAX_CHUNKS_PER_DOCUMENT = 400

function normalizeExtractedText(raw: string): string {
  return raw
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .replace(/[\t ]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

export async function extractTextFromDocument(
  buffer: Buffer,
  extension: DocumentExtension
): Promise<string> {
  let rawText = ''

  switch (extension) {
    case 'pdf': {
      const parsed = await pdfParse(buffer)
      rawText = parsed.text ?? ''
      break
    }

    case 'docx': {
      const result = await mammoth.extractRawText({ buffer })
      rawText = result.value ?? ''
      break
    }

    case 'txt': {
      rawText = buffer.toString('utf-8')
      break
    }
  }

  const normalized = normalizeExtractedText(rawText)

  if (!normalized || normalized.length < 5) {
    const error = new Error(
      'No readable text could be extracted from this document.'
    )
    Object.assign(error, { status: 400 })
    throw error
  }

  return normalized
}

export interface TextChunk {
  chunkIndex: number
  content: string
  tokenEstimate: number
}

export function chunkDocumentText(
  text: string,
  chunkSize = 1000,
  overlap = 200
): TextChunk[] {
  const cleaned = normalizeExtractedText(text)
  if (!cleaned) {
    return []
  }

  const chunks: TextChunk[] = []
  let start = 0
  let chunkIndex = 0

  while (start < cleaned.length && chunkIndex < MAX_CHUNKS_PER_DOCUMENT) {
    const maxEnd = Math.min(start + chunkSize, cleaned.length)
    let end = maxEnd

    if (maxEnd < cleaned.length) {
      const minAcceptableBreak = start + Math.floor(chunkSize * 0.55)
      const paragraphBreak = cleaned.lastIndexOf('\n\n', maxEnd)
      const sentenceBreak = Math.max(
        cleaned.lastIndexOf('. ', maxEnd),
        cleaned.lastIndexOf('? ', maxEnd),
        cleaned.lastIndexOf('! ', maxEnd)
      )
      const spaceBreak = cleaned.lastIndexOf(' ', maxEnd)

      if (paragraphBreak >= minAcceptableBreak) {
        end = paragraphBreak + 2
      } else if (sentenceBreak >= minAcceptableBreak) {
        end = sentenceBreak + 2
      } else if (spaceBreak >= minAcceptableBreak) {
        end = spaceBreak + 1
      }
    }

    const slice = cleaned.slice(start, end).trim()
    if (slice.length > 0) {
      chunks.push({
        chunkIndex,
        content: slice,
        tokenEstimate: Math.max(1, Math.ceil(slice.length / 4)),
      })
      chunkIndex += 1
    }

    if (end >= cleaned.length) {
      break
    }

    const nextStart = Math.max(start + 1, end - overlap)
    start = nextStart
  }

  return chunks
}
