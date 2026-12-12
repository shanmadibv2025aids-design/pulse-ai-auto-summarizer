import { z } from 'zod'

export const askDocumentQuestionSchema = z
  .object({
    question: z
      .string()
      .trim()
      .min(2, 'Please enter a question with at least 2 characters')
      .max(1000, 'Question cannot exceed 1000 characters'),
    documentIds: z
      .array(
        z
          .string()
          .regex(/^[a-fA-F0-9]{24}$/, 'Each document ID must be a valid ID')
      )
      .max(20, 'You can filter by up to 20 documents at a time')
      .optional(),
  })
  .strict()

export type AskDocumentQuestionInput = z.infer<typeof askDocumentQuestionSchema>
