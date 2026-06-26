import { Buffer } from 'node:buffer'
import { NextRequest, NextResponse } from 'next/server'
import { getLanguageName } from '@/lib/constants/languages'
import { generateGeminiContent, isGeminiConfigured } from '@/lib/ai/gemini'
import {
  MAX_AUDIO_INPUT_BYTES,
  MAX_AUDIO_REQUEST_BYTES,
  enforceApiGuards,
  enforceBlobLimit,
  enforceTextLimit,
} from '@/lib/api/abuse-guard'
import {
  createRequestId,
  geminiTemporaryUnavailableResponse,
  internalServerError,
  logServerError,
} from '@/lib/api/error-response'

type PlaygroundAudioFeature = 'translate' | 'alternatives' | 'correction' | 'scale' | 'tts'
type ProficiencyLevel = 'beginner' | 'intermediate' | 'advanced'

const SUPPORTED_FEATURES = new Set<PlaygroundAudioFeature>([
  'translate',
  'alternatives',
  'correction',
  'scale',
  'tts',
])

const SCALE_LEVEL_DESCRIPTIONS: Record<ProficiencyLevel, string> = {
  beginner:
    'A1-A2 level: Use very simple vocabulary, short sentences, basic grammar, and common everyday words.',
  intermediate:
    'B1-B2 level: Use moderately complex vocabulary, varied sentence structures, and natural expressions.',
  advanced:
    'C1-C2 level: Use sophisticated vocabulary, nuanced phrasing, and fluent natural expression.',
}

type CorrectionAnalysis = {
  correctedSentence: string
  overallScore: number
  issues: unknown[]
  wordSuggestions: unknown[]
  praise: string
  tip: string
}

function parseFeature(value: FormDataEntryValue | null): PlaygroundAudioFeature | null {
  if (typeof value !== 'string') {
    return null
  }

  const normalized = value.trim().toLowerCase()
  if (!SUPPORTED_FEATURES.has(normalized as PlaygroundAudioFeature)) {
    return null
  }

  return normalized as PlaygroundAudioFeature
}

function parseStringValue(value: FormDataEntryValue | null): string {
  return typeof value === 'string' ? value.trim() : ''
}

function parseJsonObject(raw: string): Record<string, unknown> | null {
  try {
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null
  } catch {
    const start = raw.indexOf('{')
    const end = raw.lastIndexOf('}')
    if (start === -1 || end === -1 || end <= start) {
      return null
    }
    try {
      const parsed = JSON.parse(raw.slice(start, end + 1))
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : null
    } catch {
      return null
    }
  }
}

function parseStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return []
  }
  return value.filter((item): item is string => typeof item === 'string').map((item) => item.trim())
}

function parseCorrectionAnalysis(value: unknown): CorrectionAnalysis {
  if (!value || typeof value !== 'object') {
    return {
      correctedSentence: '',
      overallScore: 100,
      issues: [],
      wordSuggestions: [],
      praise: '',
      tip: '',
    }
  }

  const candidate = value as Record<string, unknown>
  return {
    correctedSentence:
      typeof candidate.correctedSentence === 'string' ? candidate.correctedSentence : '',
    overallScore: typeof candidate.overallScore === 'number' ? candidate.overallScore : 100,
    issues: Array.isArray(candidate.issues) ? candidate.issues : [],
    wordSuggestions: Array.isArray(candidate.wordSuggestions) ? candidate.wordSuggestions : [],
    praise: typeof candidate.praise === 'string' ? candidate.praise : '',
    tip: typeof candidate.tip === 'string' ? candidate.tip : '',
  }
}

async function generateAudioPrompt(audio: Blob, prompt: string): Promise<string> {
  const mimeType = audio.type || 'audio/webm'
  const audioBase64 = Buffer.from(await audio.arrayBuffer()).toString('base64')

  const result = await generateGeminiContent({
    request: [
      {
        inlineData: {
          data: audioBase64,
          mimeType,
        },
      },
      {
        text: prompt,
      },
    ],
  })

  const response = await result.response
  return response.text().trim()
}

export async function POST(request: NextRequest) {
  try {
    const guardResponse = enforceApiGuards(request, {
      routeKey: 'playground-audio',
      preset: 'aiTranscribe',
      maxBodyBytes: MAX_AUDIO_REQUEST_BYTES,
    })
    if (guardResponse) {
      return guardResponse
    }

    if (!isGeminiConfigured()) {
      return NextResponse.json({ error: 'Service not configured' }, { status: 500 })
    }

    const formData = await request.formData()
    const feature = parseFeature(formData.get('feature'))
    const file = formData.get('audio')

    if (!feature) {
      return NextResponse.json({ error: 'Invalid feature' }, { status: 400 })
    }
    if (!file || !(file instanceof Blob)) {
      return NextResponse.json({ error: 'Missing audio file' }, { status: 400 })
    }

    const audioLimit = enforceBlobLimit('audio', file, MAX_AUDIO_INPUT_BYTES)
    if (audioLimit) {
      return audioLimit
    }

    if (feature === 'translate') {
      const targetLanguage = parseStringValue(formData.get('targetLanguage'))
      if (!targetLanguage) {
        return NextResponse.json({ error: 'Missing required field: targetLanguage' }, { status: 400 })
      }

      const targetLanguageLimit = enforceTextLimit('targetLanguage', targetLanguage, 32)
      if (targetLanguageLimit) {
        return targetLanguageLimit
      }

      const targetLanguageName = getLanguageName(targetLanguage)
      const prompt = `You are a professional translator. The user input is spoken audio.
Listen to the audio and return ONLY valid JSON in this exact format:
{
  "original": "spoken sentence in original language",
  "translations": {
    "direct": "accurate and natural translation in ${targetLanguageName}",
    "formal": "more polished/professional translation in ${targetLanguageName}",
    "casual": "friendly/conversational translation in ${targetLanguageName}"
  }
}
No markdown. No explanations.`

      const raw = await generateAudioPrompt(file, prompt)
      const parsed = parseJsonObject(raw)
      const translationsCandidate =
        parsed?.translations && typeof parsed.translations === 'object'
          ? (parsed.translations as Record<string, unknown>)
          : null
      const fallback = raw.trim()

      return NextResponse.json({
        original: typeof parsed?.original === 'string' ? parsed.original.trim() : '',
        targetLanguage,
        translations: {
          direct:
            typeof translationsCandidate?.direct === 'string'
              ? translationsCandidate.direct.trim()
              : fallback,
          formal:
            typeof translationsCandidate?.formal === 'string'
              ? translationsCandidate.formal.trim()
              : fallback,
          casual:
            typeof translationsCandidate?.casual === 'string'
              ? translationsCandidate.casual.trim()
              : fallback,
        },
      })
    }

    if (feature === 'alternatives') {
      const prompt = `You are a writing assistant. The user input is spoken audio.
Listen to the audio and generate exactly 3 alternative ways to express the same idea in the SAME language as the input.
Return ONLY valid JSON in this exact format:
{
  "original": "spoken sentence in original language",
  "alternatives": ["professional rewrite", "friendly rewrite", "concise rewrite"]
}
No markdown. No explanations.`

      const raw = await generateAudioPrompt(file, prompt)
      const parsed = parseJsonObject(raw)
      const fallbackLines = raw
        .split('\n')
        .map((line) => line.replace(/^[\d\.\-\*]\s*/, '').trim())
        .filter((line) => line.length > 0)
      const alternatives = parseStringArray(parsed?.alternatives)

      const normalized = (alternatives.length > 0 ? alternatives : fallbackLines).slice(0, 3)
      while (normalized.length < 3) {
        normalized.push(parsed?.original && typeof parsed.original === 'string' ? parsed.original : '')
      }

      return NextResponse.json({
        original: typeof parsed?.original === 'string' ? parsed.original.trim() : '',
        alternatives: normalized,
      })
    }

    if (feature === 'correction') {
      const feedbackLanguage = parseStringValue(formData.get('feedbackLanguage'))
      if (feedbackLanguage) {
        const feedbackLanguageLimit = enforceTextLimit('feedbackLanguage', feedbackLanguage, 32)
        if (feedbackLanguageLimit) {
          return feedbackLanguageLimit
        }
      }

      const feedbackLangName = feedbackLanguage ? getLanguageName(feedbackLanguage) : null
      const feedbackInstruction = feedbackLangName
        ? `Write ALL feedback fields in ${feedbackLangName}.`
        : 'Write feedback fields in the same language as the spoken input.'

      const prompt = `You are an expert language teacher. The user input is spoken audio.
${feedbackInstruction}
Analyze the spoken sentence and return ONLY valid JSON in this exact format:
{
  "original": "spoken sentence in original language",
  "analysis": {
    "correctedSentence": "corrected sentence in original language",
    "overallScore": 85,
    "issues": [
      {
        "type": "grammar|spelling|word_choice|punctuation|style",
        "original": "incorrect phrase",
        "correction": "corrected phrase",
        "explanation": "brief explanation",
        "position": "beginning|middle|end of sentence"
      }
    ],
    "wordSuggestions": [
      {
        "original": "word to improve",
        "alternatives": ["option 1", "option 2"],
        "reason": "why these options help"
      }
    ],
    "praise": "encouraging note",
    "tip": "one practical tip"
  }
}
If there are no issues, return an empty "issues" array and a high score.
No markdown. No explanations.`

      const raw = await generateAudioPrompt(file, prompt)
      const parsed = parseJsonObject(raw)
      const analysis = parseCorrectionAnalysis(parsed?.analysis)
      if (!analysis.correctedSentence) {
        analysis.praise = analysis.praise || 'Unable to fully correct. Please try again.'
      }

      return NextResponse.json({
        original: typeof parsed?.original === 'string' ? parsed.original.trim() : '',
        analysis,
      })
    }

    if (feature === 'scale') {
      const targetLevel = parseStringValue(formData.get('targetLevel')).toLowerCase()
      const language = parseStringValue(formData.get('language'))

      if (
        targetLevel !== 'beginner' &&
        targetLevel !== 'intermediate' &&
        targetLevel !== 'advanced'
      ) {
        return NextResponse.json(
          { error: 'Invalid target level. Must be beginner, intermediate, or advanced' },
          { status: 400 }
        )
      }

      if (language) {
        const languageLimit = enforceTextLimit('language', language, 32)
        if (languageLimit) {
          return languageLimit
        }
      }

      const typedTargetLevel = targetLevel as ProficiencyLevel
      const languageInfo = language
        ? `The spoken language is ${language}.`
        : 'Detect the spoken language automatically.'

      const prompt = `You are a language complexity scaler for language learners.
The user input is spoken audio. ${languageInfo}
Rewrite it for ${typedTargetLevel.toUpperCase()} level.
Level description: ${SCALE_LEVEL_DESCRIPTIONS[typedTargetLevel]}

Return ONLY valid JSON in this exact format:
{
  "original": "spoken sentence in original language",
  "scaledText": "rewritten sentence at target level in same language",
  "targetLevel": "${typedTargetLevel}",
  "originalLevel": "beginner|intermediate|advanced|unknown",
  "wasScaled": true,
  "changes": ["short note about what changed"]
}
Do not change meaning or intent.
No markdown. No explanations.`

      const raw = await generateAudioPrompt(file, prompt)
      const parsed = parseJsonObject(raw)

      return NextResponse.json({
        original: typeof parsed?.original === 'string' ? parsed.original.trim() : '',
        scaledText: typeof parsed?.scaledText === 'string' ? parsed.scaledText.trim() : raw.trim(),
        targetLevel: typedTargetLevel,
        originalLevel:
          typeof parsed?.originalLevel === 'string' ? parsed.originalLevel : 'unknown',
        wasScaled: typeof parsed?.wasScaled === 'boolean' ? parsed.wasScaled : false,
        changes: parseStringArray(parsed?.changes),
      })
    }

    const targetLanguage = parseStringValue(formData.get('targetLanguage'))
    if (targetLanguage) {
      const targetLanguageLimit = enforceTextLimit('targetLanguage', targetLanguage, 32)
      if (targetLanguageLimit) {
        return targetLanguageLimit
      }
    }

    const ttsPrompt = `Transcribe the spoken audio into text in the original language (do not translate).
Return ONLY valid JSON in this exact format:
{"text":"transcribed text"}
If no speech is detected, return {"text":""}.
No markdown. No explanations.`

    const raw = await generateAudioPrompt(file, ttsPrompt)
    const parsed = parseJsonObject(raw)

    return NextResponse.json({
      text: typeof parsed?.text === 'string' ? parsed.text.trim() : raw.trim(),
    })
  } catch (error) {
    const requestId = createRequestId()
    logServerError('playground audio API', requestId, error)
    const geminiFailure = geminiTemporaryUnavailableResponse(error, requestId)
    if (geminiFailure) {
      return geminiFailure
    }
    return internalServerError('Failed to process audio', requestId)
  }
}
