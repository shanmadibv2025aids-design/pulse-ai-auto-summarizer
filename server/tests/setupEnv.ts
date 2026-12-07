// Isolated test-only environment variables; prevents reading or modifying production resources.
process.env.NODE_ENV = 'test'
process.env.PORT = '5000'
process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/pulseworks_test'
process.env.CLIENT_URL = 'http://localhost:5173'
process.env.CLOUDINARY_CLOUD_NAME = 'test-cloud'
process.env.CLOUDINARY_API_KEY = 'test-cloudinary-key'
process.env.CLOUDINARY_API_SECRET = 'test-cloudinary-secret'
process.env.JWT_SECRET = 'a'.repeat(128)
process.env.JWT_EXPIRES_IN = '1d'
process.env.OPENROUTER_API_KEY = 'test-openrouter-key'
process.env.OPENROUTER_MODEL = 'test-openrouter-model'
