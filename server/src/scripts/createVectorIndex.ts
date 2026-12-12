import mongoose from 'mongoose'

import { connectDatabase } from '../config/database.js'
import { env } from '../config/env.js'
import { DocumentChunk } from '../models/DocumentChunk.js'
import { LOCAL_EMBEDDING_DIMENSIONS } from '../services/embeddingService.js'

async function createVectorIndex(): Promise<void> {
  const dimensionsArg = Number(process.argv[2])
  const numDimensions =
    Number.isInteger(dimensionsArg) && dimensionsArg > 0
      ? dimensionsArg
      : LOCAL_EMBEDDING_DIMENSIONS

  await connectDatabase()

  const collection = mongoose.connection.collection(DocumentChunk.collection.name)

  try {
    const existingIndexes = await collection.listSearchIndexes(env.MONGODB_VECTOR_INDEX).toArray()
    if (existingIndexes.length > 0) {
      console.log(
        `MongoDB Atlas Vector Search index "${env.MONGODB_VECTOR_INDEX}" already exists.`
      )
      return
    }

    const indexName = await collection.createSearchIndex({
      name: env.MONGODB_VECTOR_INDEX,
      type: 'vectorSearch',
      definition: {
        fields: [
          {
            type: 'vector',
            path: 'embedding',
            numDimensions,
            similarity: 'cosine',
          },
          {
            type: 'filter',
            path: 'documentId',
          },
          {
            type: 'filter',
            path: 'embeddingDimensions',
          },
        ],
      },
    })

    console.log(
      `Created MongoDB Atlas Vector Search index "${indexName}" (${numDimensions} dimensions).`
    )
  } finally {
    await mongoose.disconnect()
  }
}

void createVectorIndex().catch((error) => {
  console.error('Failed to create Atlas Vector Search index:', error)
  process.exit(1)
})
