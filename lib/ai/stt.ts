import { generateGeminiContent, isGeminiConfigured } from '@/lib/ai/gemini'
import { LANGUAGES } from '@/lib/constants/languages'

const LANGUAGE_CODES = new Set(LANGUAGES.map((language) => language.code))
const LANGUAGE_NAME_TO_CODE = new Map(
  LANGUAGES.map((language) => [language.name.toLowerCase(), language.code])
)

function tryParseJson(raw: string): unknown | null {
  try {
    return JSON.parse(raw)
  } catch {
    const start = raw.indexOf('{')
    const end = raw.lastIndexOf('}')
    if (start !== -1 && end !== -1 && end > start) {
      try {
        return JSON.parse(raw.slice(start, end + 1))
      } catch {
        return null
      }
    }
  }
  return null
}

function normalizeLanguage(input: string | null | undefined): string | undefined {
  if (!input) return undefined
  const normalized = input.trim().toLowerCase()
  if (LANGUAGE_CODES.has(normalized)) {
    return normalized
  }
  const byName = LANGUAGE_NAME_TO_CODE.get(normalized)
  return byName || undefined
}

export function parseTranscriptionResponse(raw: string): { text: string; language?: string } {
  const parsed = tryParseJson(raw)
  if (parsed && typeof parsed === 'object') {
    const candidate = parsed as { text?: unknown; language?: unknown }
    const text = typeof candidate.text === 'string' ? candidate.text.trim() : ''
    const language =
      typeof candidate.language === 'string'
        ? normalizeLanguage(candidate.language)
        : undefined
    return { text, language }
  }

  return { text: raw.trim() }
}

export async function transcribeAudioWithGemini(
  audio: Blob
): Promise<{ text: string; language?: string }> {
  if (!isGeminiConfigured()) {
    throw new Error('Gemini API key is not configured')
  }

  const mimeType = audio.type || 'audio/webm'
  const arrayBuffer = await audio.arrayBuffer()
  const base64Data = Buffer.from(arrayBuffer).toString('base64')
  const supportedCodes = LANGUAGES.map((language) => language.code).join(', ')
  const instructions = `Transcribe the spoken audio into text in the original language (do not translate).
Detect the spoken language and respond with JSON: {"text":"...","language":"<code>"}.
Use only these language codes: ${supportedCodes}. If unsure, omit language or use "unknown".
Return only JSON with no extra commentary.`

  const result = await generateGeminiContent({
    request: [
      {
        inlineData: {
          data: base64Data,
          mimeType,
        },
      },
      {
        text: instructions,
      },
    ],
  })

  const response = await result.response
  return parseTranscriptionResponse(response.text().trim())
}
