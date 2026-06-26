import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts'

export const DEFAULT_TTS_VOICE = 'en-US-AriaNeural'

const DEFAULT_VOICE_BY_LANGUAGE: Record<string, string> = {
  ar: 'ar-SA-ZariyahNeural',
  de: 'de-DE-KatjaNeural',
  en: 'en-US-AriaNeural',
  es: 'es-ES-ElviraNeural',
  fr: 'fr-FR-DeniseNeural',
  hi: 'hi-IN-SwaraNeural',
  it: 'it-IT-ElsaNeural',
  ja: 'ja-JP-NanamiNeural',
  ko: 'ko-KR-SunHiNeural',
  nl: 'nl-NL-ColetteNeural',
  pl: 'pl-PL-ZofiaNeural',
  pt: 'pt-BR-FranciscaNeural',
  ru: 'ru-RU-SvetlanaNeural',
  sv: 'sv-SE-SofieNeural',
  tr: 'tr-TR-EmelNeural',
  zh: 'zh-CN-XiaoxiaoNeural',
}

export function normalizeLocale(value: string): string {
  return value.trim().toLowerCase().replace(/_/g, '-')
}

export function toOptionalString(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : undefined
}

export function pickTtsVoice(
  language: string | undefined,
  requestedVoice: string | undefined
): string {
  if (requestedVoice) {
    return requestedVoice
  }

  if (language) {
    const normalized = normalizeLocale(language)
    const localeVoice = DEFAULT_VOICE_BY_LANGUAGE[normalized]
    if (localeVoice) {
      return localeVoice
    }

    const languageCode = normalized.split('-')[0]
    const languageVoice = DEFAULT_VOICE_BY_LANGUAGE[languageCode]
    if (languageVoice) {
      return languageVoice
    }
  }

  return DEFAULT_TTS_VOICE
}

export function normalizeTtsRate(value: unknown): string {
  let numericValue = 0

  if (typeof value === 'number' && Number.isFinite(value)) {
    numericValue = value
  } else if (typeof value === 'string' && value.trim().length > 0) {
    const parsed = Number(value.trim().replace('%', ''))
    if (Number.isFinite(parsed)) {
      numericValue = parsed
    }
  }

  const clamped = Math.max(-50, Math.min(50, Math.round(numericValue)))
  return `${clamped >= 0 ? '+' : ''}${clamped}%`
}

export async function synthesizeSpeechWithEdgeTts(params: {
  text: string
  language?: string
  voice?: string
  rate?: number | string
}): Promise<Buffer> {
  const { text, language, voice, rate } = params
  const tts = new MsEdgeTTS()
  const selectedVoice = pickTtsVoice(language, toOptionalString(voice))
  const selectedRate = normalizeTtsRate(rate)

  try {
    await tts.setMetadata(selectedVoice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3)
    const { audioStream } = tts.toStream(text, { rate: selectedRate })
    const chunks: Buffer[] = []

    for await (const chunk of audioStream) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
    }

    const audioBuffer = Buffer.concat(chunks)
    if (audioBuffer.length === 0) {
      throw new Error('Generated TTS audio is empty')
    }

    return audioBuffer
  } finally {
    tts.close()
  }
}
