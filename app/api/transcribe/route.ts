import { NextRequest, NextResponse } from 'next/server'
import { isGeminiConfigured } from '@/lib/ai/gemini'
import { transcribeAudioWithGemini } from '@/lib/ai/stt'
import {
  MAX_AUDIO_INPUT_BYTES,
  MAX_AUDIO_REQUEST_BYTES,
  enforceApiGuards,
  enforceBlobLimit,
} from '@/lib/api/abuse-guard'
import {
  createRequestId,
  geminiTemporaryUnavailableResponse,
  internalServerError,
  logServerError,
} from '@/lib/api/error-response'

export async function POST(request: NextRequest) {
  try {
    const guardResponse = enforceApiGuards(request, {
      routeKey: 'transcribe',
      preset: 'aiTranscribe',
      maxBodyBytes: MAX_AUDIO_REQUEST_BYTES,
    })
    if (guardResponse) {
      return guardResponse
    }

    if (!isGeminiConfigured()) {
      console.error('[transcribe API] Gemini API key is not configured')
      return NextResponse.json({ error: 'Transcription service not configured' }, { status: 500 })
    }

    const formData = await request.formData()
    const file = formData.get('audio')

    if (!file || !(file instanceof Blob)) {
      console.error('[transcribe API] Missing or invalid audio file')
      return NextResponse.json({ error: 'Missing audio file' }, { status: 400 })
    }

    const audioLimit = enforceBlobLimit('audio', file, MAX_AUDIO_INPUT_BYTES)
    if (audioLimit) {
      return audioLimit
    }

    const { text, language } = await transcribeAudioWithGemini(file)

    return NextResponse.json({
      text,
      language,
    })
  } catch (error) {
    const requestId = createRequestId()
    logServerError('transcribe API', requestId, error)
    const geminiFailure = geminiTemporaryUnavailableResponse(error, requestId)
    if (geminiFailure) {
      return geminiFailure
    }
    return internalServerError('Transcription failed', requestId)
  }
}
