import {
  GoogleGenerativeAI,
  type GenerateContentResult,
  type GenerateContentStreamResult,
  type GenerativeModel,
  type SingleRequestOptions,
} from '@google/generative-ai'

const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash-lite-preview-09-2025'

type GenerateContentInput = Parameters<GenerativeModel['generateContent']>[0]
type GenerateContentStreamInput = Parameters<GenerativeModel['generateContentStream']>[0]

type GenerateGeminiContentOptions = {
  request: GenerateContentInput
  model?: string
  requestOptions?: SingleRequestOptions
}

type GenerateGeminiContentStreamOptions = {
  request: GenerateContentStreamInput
  model?: string
  requestOptions?: SingleRequestOptions
}

let cachedClient: { apiKey: string; client: GoogleGenerativeAI } | null = null

function loadGeminiApiKey(): string | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim()
  return apiKey || null
}

export function isGeminiConfigured(): boolean {
  return Boolean(loadGeminiApiKey())
}

function getClient(apiKey: string): GoogleGenerativeAI {
  if (!cachedClient || cachedClient.apiKey !== apiKey) {
    cachedClient = {
      apiKey,
      client: new GoogleGenerativeAI(apiKey),
    }
  }
  return cachedClient.client
}

export async function generateGeminiContent(
  options: GenerateGeminiContentOptions
): Promise<GenerateContentResult> {
  const apiKey = loadGeminiApiKey()
  if (!apiKey) {
    throw new Error('Gemini API key is not configured')
  }

  const modelName = options.model ?? DEFAULT_GEMINI_MODEL
  const client = getClient(apiKey)
  const model = client.getGenerativeModel({ model: modelName })
  return model.generateContent(options.request, options.requestOptions)
}

export async function generateGeminiContentStream(
  options: GenerateGeminiContentStreamOptions
): Promise<GenerateContentStreamResult> {
  const apiKey = loadGeminiApiKey()
  if (!apiKey) {
    throw new Error('Gemini API key is not configured')
  }

  const modelName = options.model ?? DEFAULT_GEMINI_MODEL
  const client = getClient(apiKey)
  const model = client.getGenerativeModel({ model: modelName })
  return model.generateContentStream(options.request, options.requestOptions)
}
