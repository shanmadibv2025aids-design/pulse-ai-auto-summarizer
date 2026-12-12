
import dotenv from 'dotenv'
import { z } from 'zod'

dotenv.config()

const envSchema = z.object({
  PORT: z.coerce.number().int().positive().default(5000),

  NODE_ENV: z
    .enum(['development', 'production', 'test'])
    .default('development'),

  MONGODB_URI: z
    .string()
    .min(1, 'MongoDB connection URI is required'),

  CLIENT_URL: z
    .string()
    .url('CLIENT_URL must be a valid URL'),

  CLOUDINARY_CLOUD_NAME: z
    .string()
    .min(1, 'Cloudinary cloud name is required'),

  CLOUDINARY_API_KEY: z
    .string()
    .min(1, 'Cloudinary API key is required'),

  CLOUDINARY_API_SECRET: z
    .string()
    .min(1, 'Cloudinary API secret is required'),

  JWT_SECRET: z
    .string()
    .regex(
      /^[a-fA-F0-9]{128}$/,
      'JWT_SECRET must be a 64-byte hexadecimal secret'
    ),

  JWT_EXPIRES_IN: z
    .string()
    .default('1d'),

  OPENROUTER_API_KEY: z
    .string()
    .min(1, 'OpenRouter API key is required'),

  OPENROUTER_MODEL: z
    .string()
    .min(1, 'OpenRouter model is required')
    .default('openrouter/free'),

  VECTOR_STORE: z
    .enum(['mongodb', 'pinecone'])
    .default('mongodb'),

  MONGODB_VECTOR_INDEX: z
    .string()
    .min(1)
    .default('document_chunks_vector_index'),

  EMBEDDING_PROVIDER: z
    .enum(['auto', 'openrouter', 'local'])
    .default('auto'),

  OPENROUTER_EMBEDDING_MODEL: z
    .string()
    .min(1)
    .default('nvidia/nemotron-3.5-embed-1b:free'),

  PINECONE_API_KEY: z.string().optional(),

  PINECONE_INDEX_HOST: z
    .string()
    .url('PINECONE_INDEX_HOST must be a valid URL')
    .optional()
    .or(z.literal('')),

  PINECONE_NAMESPACE: z
    .string()
    .min(1)
    .default('pulseworks-docs'),
})

const parsedEnv = envSchema.safeParse(process.env)

if (!parsedEnv.success) {
  console.error(
    'Invalid environment configuration:',
    parsedEnv.error.flatten().fieldErrors
  )

  process.exit(1)
}

export const env = parsedEnv.data
