'use client'

import { useEffect, useRef, useState, type ReactElement } from 'react'
import Link from 'next/link'
import { useParams, useRouter, useSearchParams } from 'next/navigation'
import MarkdownMessage from '@/components/ai/MarkdownMessage'
import VoiceMessagePlayer from '@/components/chat/VoiceMessagePlayer'
import { postJsonWithRetry } from '@/lib/ai/apiRequestQueue'
import { transcribeAudioWithRetry } from '@/lib/ai/transcriptionQueue'
import { createClient } from '@/lib/supabase/client'
import { clearFocusedCorrection, loadFocusedCorrection } from '@/lib/corrections/client'
import useEdgeTtsPlayer from '@/hooks/useEdgeTtsPlayer'

const LANGUAGES = [
  { code: 'en', name: 'English' },
  { code: 'es', name: 'Spanish' },
  { code: 'fr', name: 'French' },
  { code: 'de', name: 'German' },
  { code: 'it', name: 'Italian' },
  { code: 'pt', name: 'Portuguese' },
  { code: 'ru', name: 'Russian' },
  { code: 'zh', name: 'Chinese' },
  { code: 'ja', name: 'Japanese' },
  { code: 'ko', name: 'Korean' },
  { code: 'ar', name: 'Arabic' },
  { code: 'hi', name: 'Hindi' },
  { code: 'ne', name: 'Nepali' },
  { code: 'nl', name: 'Dutch' },
  { code: 'sv', name: 'Swedish' },
  { code: 'pl', name: 'Polish' },
  { code: 'tr', name: 'Turkish' },
]

type FeatureKey = 'translate' | 'alternatives' | 'correction' | 'scale' | 'stt' | 'tts'
type ProficiencyLevel = 'beginner' | 'intermediate' | 'advanced'
type TranscriptionStatus = 'processing' | 'ready' | 'failed'

interface FeatureOption {
  key: FeatureKey
  label: string
  icon: ReactElement
}

const DEFAULT_FEATURE: FeatureKey = 'translate'
const FEATURE_KEYS: FeatureKey[] = ['translate', 'alternatives', 'correction', 'scale', 'stt', 'tts']
const PLAYGROUND_STORAGE_KEY = 'playgroundDraftText'

const FEATURE_OPTIONS: FeatureOption[] = [
  {
    key: 'translate',
    label: 'Translate',
    icon: (
      <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={2}
          d="M3 5h12M9 3v2m1.048 9.5A18.022 18.022 0 016.412 9m6.088 9h7M11 21l5-10 5 10M12.751 5C11.783 10.77 8.07 15.61 3 18.129"
        />
      </svg>
    ),
  },
  {
    key: 'alternatives',
    label: 'Alternatives',
    icon: (
      <svg className="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <defs>
          <marker
            id="alternatives-arrowhead"
            markerWidth="4"
            markerHeight="4"
            refX="4"
            refY="2"
            orient="auto"
            markerUnits="userSpaceOnUse"
          >
            <path d="M0 0L6 2L0 4Z" fill="currentColor" />
          </marker>
        </defs>
        <circle cx="3.5" cy="12" r="1.5" fill="currentColor" stroke="none" />
        <line x1="5" y1="12" x2="8" y2="12" strokeWidth={2} strokeLinecap="round" />
        <line x1="8" y1="12" x2="20" y2="12" strokeWidth={2} strokeLinecap="round" markerEnd="url(#alternatives-arrowhead)" />
        <line x1="8" y1="12" x2="17" y2="5" strokeWidth={2} strokeLinecap="round" markerEnd="url(#alternatives-arrowhead)" />
        <line x1="8" y1="12" x2="17" y2="19" strokeWidth={2} strokeLinecap="round" markerEnd="url(#alternatives-arrowhead)" />
      </svg>
    ),
  },
  {
    key: 'correction',
    label: 'Correction',
    icon: (
      <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={2}
          d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
        />
      </svg>
    ),
  },
  {
    key: 'scale',
    label: 'Scale',
    icon: (
      <svg className="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path
          fill="currentColor"
          d="M6 18V14H10V10H14V6H18V18H6Z"
        />
      </svg>
    ),
  },
  {
    key: 'stt',
    label: 'Speech to Text',
    icon: (
      <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={2}
          d="M12 3a3 3 0 00-3 3v6a3 3 0 006 0V6a3 3 0 00-3-3zm-7 9a1 1 0 00-2 0 9 9 0 008 8.94V23h2v-2.06A9 9 0 0021 12a1 1 0 10-2 0 7 7 0 11-14 0z"
        />
      </svg>
    ),
  },
  {
    key: 'tts',
    label: 'Text to Speech',
    icon: (
      <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={2}
          d="M11 5L6 9H3v6h3l5 4V5zm4.5 3.5a5 5 0 010 7m2.8-9.8a9 9 0 010 12.6"
        />
      </svg>
    ),
  },
]

const LEVEL_INFO: Record<ProficiencyLevel, { label: string; description: string }> = {
  beginner: { label: 'Beginner', description: 'A1-A2: Simple vocabulary, short sentences' },
  intermediate: { label: 'Intermediate', description: 'B1-B2: Balanced complexity, some idioms' },
  advanced: { label: 'Advanced', description: 'C1-C2: Sophisticated, nuanced language' },
}

interface ScaleResult {
  original: string
  scaledText: string
  targetLevel: ProficiencyLevel
  originalLevel: string
  wasScaled: boolean
  changes: string[]
}

interface Issue {
  type: 'grammar' | 'spelling' | 'word_choice' | 'punctuation' | 'style'
  original: string
  correction: string
  explanation: string
  position: string
}

interface WordSuggestion {
  original: string
  alternatives: string[]
  reason: string
}

interface Correction {
  correctedSentence: string
  overallScore: number
  issues: Issue[]
  wordSuggestions: WordSuggestion[]
  praise: string
  tip: string
}

interface PlaygroundMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  created_at: string
  audio_url?: string
  transcription_status?: TranscriptionStatus
  speechLanguage?: string
  speechText?: string
}

interface AssistantReply {
  content: string
  speechLanguage: string
  speechText?: string
  autoPlay?: boolean
}

interface FeatureExecutionResult {
  userText: string
  assistantReplies: AssistantReply[]
}

function createMessageId() {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID()
  }
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`
}

function formatMessageTime(dateString: string): string {
  const date = new Date(dateString)
  const now = new Date()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const messageDate = new Date(date.getFullYear(), date.getMonth(), date.getDate())

  const timeStr = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  const dateLabel =
    messageDate.getTime() === today.getTime()
      ? 'Today'
      : date.toLocaleDateString([], { day: 'numeric', month: 'short' })

  return `${timeStr}, ${dateLabel}`
}

function getLanguageName(code: string): string {
  const match = LANGUAGES.find((lang) => lang.code === code)
  return match?.name || code
}

function buildTranslationReplies(
  targetLanguage: string,
  translations: { direct: string; formal: string; casual: string }
): AssistantReply[] {
  const languageLabel = getLanguageName(targetLanguage)
  const variants: Array<{
    key: keyof typeof translations
    title: string
    note: string
  }> = [
      { key: 'direct', title: 'Direct', note: 'Accurate and natural' },
      { key: 'formal', title: 'Formal', note: 'Professional tone' },
      { key: 'casual', title: 'Casual', note: 'Friendly and conversational' },
    ]

  return variants.map((variant) => ({
    content: [
      `**${variant.title} translation (${languageLabel})**`,
      '',
      `_${variant.note}_`,
      '',
      translations[variant.key] || '-',
    ].join('\n'),
    speechLanguage: targetLanguage,
    speechText: translations[variant.key] || '',
  }))
}

function buildAlternativeReplies(alternatives: string[], language: string): AssistantReply[] {
  const variants = [
    { title: 'Professional alternative', note: 'More polished and formal' },
    { title: 'Friendly alternative', note: 'More casual and approachable' },
    { title: 'Concise alternative', note: 'More clear and to the point' },
  ]

  const normalized = alternatives.slice(0, 3)
  while (normalized.length < 3) {
    normalized.push('')
  }

  return variants.map((variant, index) => ({
    content: [
      `**${variant.title}**`,
      '',
      `_${variant.note}_`,
      '',
      normalized[index] || 'No alternative available.',
    ].join('\n'),
    speechLanguage: language,
    speechText: normalized[index] || '',
  }))
}

function formatCorrectionReply(analysis: Correction, originalText: string): string {
  const correctedSentence = analysis.correctedSentence || originalText
  const lines: string[] = [
    '**Correction review**',
    '',
    `**Score**: ${analysis.overallScore}/100`,
    '',
    '**Corrected sentence**',
    '',
    correctedSentence,
  ]

  if (analysis.issues.length > 0) {
    lines.push('', '**Targeted fixes**')
    analysis.issues.forEach((issue) => {
      const typeLabel = issue.type.replace('_', ' ')
      lines.push(
        `- ~~${issue.original}~~ -> **${issue.correction}** (${typeLabel})`,
        `  ${issue.explanation}`
      )
    })
  } else {
    lines.push('', '**Targeted fixes**', '', '- No critical issues found.')
  }

  if (analysis.wordSuggestions.length > 0) {
    lines.push('', '**Word upgrades**')
    analysis.wordSuggestions.forEach((suggestion) => {
      const alternatives = suggestion.alternatives.map((item) => `**${item}**`).join(', ')
      lines.push(`- ${suggestion.original} -> ${alternatives}`, `  ${suggestion.reason}`)
    })
  }

  if (analysis.praise) {
    lines.push('', `**What you did well**`, '', analysis.praise)
  }

  if (analysis.tip) {
    lines.push('', `**Teacher tip**`, '', analysis.tip)
  }

  return lines.join('\n')
}

function formatScaleReply(result: ScaleResult): string {
  const targetLabel = LEVEL_INFO[result.targetLevel]?.label || result.targetLevel
  const lines: string[] = ['**Scaled result**', '', result.scaledText]

  lines.push('', `**Original level**: ${result.originalLevel}`, `**Target level**: ${targetLabel}`)

  if (result.wasScaled && result.changes.length > 0) {
    lines.push('', '**Changes**')
    result.changes.forEach((change) => {
      lines.push(`- ${change}`)
    })
  }

  return lines.join('\n')
}

export default function PlaygroundClient() {
  const [messages, setMessages] = useState<PlaygroundMessage[]>([])
  const [voiceTranscriptVisibility, setVoiceTranscriptVisibility] = useState<Record<string, boolean>>(
    {}
  )

  const [text, setText] = useState('')
  const [isInputFocused, setIsInputFocused] = useState(false)
  const [targetLanguage, setTargetLanguage] = useState('en')
  const [feedbackLanguage, setFeedbackLanguage] = useState('en')
  const [targetLevel, setTargetLevel] = useState<ProficiencyLevel>('beginner')
  const [userLanguage, setUserLanguage] = useState('en')
  const [currentError, setCurrentError] = useState('')

  const [focusedCorrection, setFocusedCorrection] = useState<{
    source: 'chat' | 'ai' | 'temporary'
    originalText: string
    analysis: Correction
  } | null>(null)

  const [isComposerRecording, setIsComposerRecording] = useState(false)
  const [composerRecordingTime, setComposerRecordingTime] = useState(0)
  const [isComposerSubmittingAudio, setIsComposerSubmittingAudio] = useState(false)
  const [isResponding, setIsResponding] = useState(false)
  const [isFeatureMenuOpen, setIsFeatureMenuOpen] = useState(false)

  const inputRef = useRef<HTMLTextAreaElement | null>(null)
  const messagesEndRef = useRef<HTMLDivElement | null>(null)
  const featureMenuRef = useRef<HTMLDivElement | null>(null)
  const audioUrlRegistryRef = useRef<Set<string>>(new Set())

  const composerRecorderRef = useRef<MediaRecorder | null>(null)
  const composerAudioChunksRef = useRef<Blob[]>([])
  const composerTimerRef = useRef<NodeJS.Timeout | null>(null)
  const composerStreamRef = useRef<MediaStream | null>(null)

  const maxInputHeight = 120
  const supabase = useRef(createClient()).current

  const {
    loadingMessageId: loadingSpeechMessageId,
    playingMessageId: playingSpeechMessageId,
    toggleSpeech,
  } = useEdgeTtsPlayer()

  const router = useRouter()
  const searchParams = useSearchParams()
  const params = useParams()
  const featureParam = params?.feature
  const featureValue = Array.isArray(featureParam) ? featureParam[0] : featureParam
  const isValidFeature = FEATURE_KEYS.includes(featureValue as FeatureKey)
  const activeFeature: FeatureKey = isValidFeature ? (featureValue as FeatureKey) : DEFAULT_FEATURE
  const isFocusedCorrectionMode = activeFeature === 'correction' && focusedCorrection !== null
  const activeFeatureOption =
    FEATURE_OPTIONS.find((feature) => feature.key === activeFeature) ?? FEATURE_OPTIONS[0]

  const isComposerBusy = isComposerRecording || isComposerSubmittingAudio
  const isInteractionLocked = isResponding || isComposerBusy

  useEffect(() => {
    if (featureValue && !isValidFeature) {
      router.replace(`/play/${DEFAULT_FEATURE}`)
    }
  }, [featureValue, isValidFeature, router])

  useEffect(() => {
    if (activeFeature !== 'correction') {
      setFocusedCorrection(null)
      return
    }

    const shouldFocus = searchParams.get('focus') === '1'
    if (!shouldFocus) {
      setFocusedCorrection(null)
      return
    }

    const payload = loadFocusedCorrection()
    if (!payload) {
      setFocusedCorrection(null)
      return
    }

    setFocusedCorrection({
      source: payload.source,
      originalText: payload.originalText,
      analysis: payload.analysis,
    })
    setText(payload.originalText)

    const userMessage: PlaygroundMessage = {
      id: createMessageId(),
      role: 'user',
      content: payload.originalText,
      created_at: new Date().toISOString(),
    }

    const assistantMessage: PlaygroundMessage = {
      id: createMessageId(),
      role: 'assistant',
      content: formatCorrectionReply(payload.analysis, payload.originalText),
      created_at: new Date().toISOString(),
      speechLanguage: feedbackLanguage || 'en',
      speechText: payload.analysis.correctedSentence || payload.originalText,
    }

    setMessages([userMessage, assistantMessage])
  }, [activeFeature, searchParams, feedbackLanguage])

  useEffect(() => {
    if (searchParams.get('openFeatureMenu') !== '1') {
      return
    }

    setIsFeatureMenuOpen(true)

    const nextParams = new URLSearchParams(searchParams.toString())
    nextParams.delete('openFeatureMenu')
    const nextQuery = nextParams.toString()
    router.replace(nextQuery ? `/play/${activeFeature}?${nextQuery}` : `/play/${activeFeature}`, {
      scroll: false,
    })
  }, [activeFeature, router, searchParams])

  useEffect(() => {
    if (!isFeatureMenuOpen) {
      return
    }

    const handlePointerDown = (event: MouseEvent) => {
      if (!featureMenuRef.current?.contains(event.target as Node)) {
        setIsFeatureMenuOpen(false)
      }
    }

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsFeatureMenuOpen(false)
      }
    }

    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleEscape)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleEscape)
    }
  }, [isFeatureMenuOpen])

  useEffect(() => {
    try {
      const draftText = sessionStorage.getItem(PLAYGROUND_STORAGE_KEY)
      if (draftText) {
        setText(draftText)
        sessionStorage.removeItem(PLAYGROUND_STORAGE_KEY)
      }
    } catch (error) {
      console.error('[Playground] Failed to read session storage draft:', error)
    }
  }, [])

  useEffect(() => {
    const el = inputRef.current
    if (!el) return
    el.style.height = 'auto'
    const nextHeight = Math.min(el.scrollHeight, maxInputHeight)
    el.style.height = `${nextHeight}px`
    el.style.overflowY = el.scrollHeight > maxInputHeight ? 'auto' : 'hidden'
  }, [text, maxInputHeight])

  useEffect(() => {
    const audioUrlRegistry = audioUrlRegistryRef.current

    async function getUserSettings() {
      const {
        data: { user },
      } = await supabase.auth.getUser()

      if (!user) {
        return
      }

      const { data: profile } = await supabase
        .from('profiles')
        .select('language_preference, feedback_language')
        .eq('id', user.id)
        .single()

      if (profile?.language_preference) {
        setUserLanguage(profile.language_preference)
        setTargetLanguage(profile.language_preference)
        setFeedbackLanguage(profile.feedback_language || profile.language_preference)
      }
    }

    void getUserSettings()

    return () => {
      if (composerTimerRef.current) {
        clearInterval(composerTimerRef.current)
      }
      if (composerStreamRef.current) {
        composerStreamRef.current.getTracks().forEach((track) => track.stop())
      }

      audioUrlRegistry.forEach((audioUrl) => {
        URL.revokeObjectURL(audioUrl)
      })
      audioUrlRegistry.clear()
    }
  }, [supabase])

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, isResponding])

  useEffect(() => {
    if (isInteractionLocked) {
      return
    }

    const id = requestAnimationFrame(() => {
      inputRef.current?.focus()
    })

    return () => cancelAnimationFrame(id)
  }, [activeFeature, isInteractionLocked])

  useEffect(() => {
    setCurrentError('')
  }, [activeFeature])

  function refocusInput() {
    requestAnimationFrame(() => {
      if (!isInteractionLocked) {
        inputRef.current?.focus()
      }
    })
  }

  async function transcribeAudio(blob: Blob): Promise<string> {
    try {
      return await transcribeAudioWithRetry(blob, {
        language: userLanguage || 'auto',
        source: 'Playground.chat.transcribeAudio',
      })
    } catch (error) {
      console.error('[Playground] Transcription error:', error)
      return ''
    }
  }

  async function executeTextFeature(inputText: string): Promise<FeatureExecutionResult> {
    if (activeFeature === 'translate') {
      const data = await postJsonWithRetry<{
        translations: {
          direct: string
          formal: string
          casual: string
        }
      }>(
        '/api/translate-with-alternatives',
        {
          text: inputText,
          targetLanguage,
        },
        { source: 'Playground.executeTextFeature.translate' }
      )

      return {
        userText: inputText,
        assistantReplies: buildTranslationReplies(targetLanguage, data.translations),
      }
    }

    if (activeFeature === 'alternatives') {
      const data = await postJsonWithRetry<{ alternatives: string[] }>(
        '/api/alternatives',
        {
          text: inputText,
        },
        { source: 'Playground.executeTextFeature.alternatives' }
      )

      return {
        userText: inputText,
        assistantReplies: buildAlternativeReplies(data.alternatives || [], userLanguage || 'en'),
      }
    }

    if (activeFeature === 'correction') {
      const data = await postJsonWithRetry<{ analysis: Correction }>(
        '/api/correction',
        {
          text: inputText,
          feedbackLanguage,
        },
        { source: 'Playground.executeTextFeature.correction' }
      )

      return {
        userText: inputText,
        assistantReplies: [
          {
            content: formatCorrectionReply(data.analysis, inputText),
            speechLanguage: feedbackLanguage || userLanguage || 'en',
            speechText: data.analysis.correctedSentence || inputText,
          },
        ],
      }
    }

    if (activeFeature === 'scale') {
      const data = await postJsonWithRetry<ScaleResult>(
        '/api/scale',
        {
          text: inputText,
          targetLevel,
          language: userLanguage,
        },
        { source: 'Playground.executeTextFeature.scale' }
      )

      return {
        userText: inputText,
        assistantReplies: [
          {
            content: formatScaleReply(data),
            speechLanguage: userLanguage || 'en',
            speechText: data.scaledText || inputText,
          },
        ],
      }
    }

    if (activeFeature === 'stt') {
      return {
        userText: inputText,
        assistantReplies: [
          {
            content: `**Transcript**\n\n${inputText}`,
            speechLanguage: userLanguage || 'en',
            speechText: inputText,
          },
        ],
      }
    }

    return {
      userText: inputText,
      assistantReplies: [
        {
          content: `**Text to Speech (${getLanguageName(targetLanguage)})**\n\n${inputText}`,
          speechLanguage: targetLanguage,
          speechText: inputText,
          autoPlay: true,
        },
      ],
    }
  }

  async function executeAudioFeature(audio: Blob): Promise<FeatureExecutionResult> {
    if (activeFeature === 'stt') {
      const transcript = (await transcribeAudio(audio)).trim()
      if (!transcript) {
        throw new Error('No speech detected. Try again.')
      }

      return {
        userText: transcript,
        assistantReplies: [
          {
            content: `**Transcript**\n\n${transcript}`,
            speechLanguage: userLanguage || 'en',
            speechText: transcript,
          },
        ],
      }
    }

    if (activeFeature === 'tts') {
      return {
        userText: '',
        assistantReplies: [
          {
            content:
              'Text to Speech currently uses typed text. Enter text and press send to generate speech.',
            speechLanguage: targetLanguage,
          },
        ],
      }
    }

    const formData = new FormData()
    formData.append('feature', activeFeature)
    formData.append('audio', audio, 'voice.webm')

    if (activeFeature === 'translate') {
      formData.append('targetLanguage', targetLanguage)
    }

    if (activeFeature === 'correction') {
      formData.append('feedbackLanguage', feedbackLanguage)
    }

    if (activeFeature === 'scale') {
      formData.append('targetLevel', targetLevel)
      formData.append('language', userLanguage)
    }

    const response = await fetch('/api/playground/audio', {
      method: 'POST',
      body: formData,
    })

    const payload = (await response.json().catch(() => null)) as Record<string, unknown> | null
    if (!response.ok) {
      throw new Error(typeof payload?.error === 'string' ? payload.error : 'Failed to process audio')
    }

    if (activeFeature === 'translate') {
      const translationsValue =
        payload?.translations && typeof payload.translations === 'object'
          ? (payload.translations as Record<string, unknown>)
          : null

      return {
        userText: typeof payload?.original === 'string' ? payload.original.trim() : '',
        assistantReplies: buildTranslationReplies(targetLanguage, {
          direct: typeof translationsValue?.direct === 'string' ? translationsValue.direct : '',
          formal: typeof translationsValue?.formal === 'string' ? translationsValue.formal : '',
          casual: typeof translationsValue?.casual === 'string' ? translationsValue.casual : '',
        }),
      }
    }

    if (activeFeature === 'alternatives') {
      const alternatives = Array.isArray(payload?.alternatives)
        ? payload.alternatives.filter((item): item is string => typeof item === 'string')
        : []

      return {
        userText: typeof payload?.original === 'string' ? payload.original.trim() : '',
        assistantReplies: buildAlternativeReplies(alternatives.slice(0, 3), userLanguage || 'en'),
      }
    }

    if (activeFeature === 'correction') {
      const analysis = payload?.analysis
      if (!analysis || typeof analysis !== 'object') {
        throw new Error('Failed to process audio')
      }

      return {
        userText: typeof payload?.original === 'string' ? payload.original.trim() : '',
        assistantReplies: [
          {
            content: formatCorrectionReply(
              analysis as Correction,
              typeof payload?.original === 'string' ? payload.original.trim() : ''
            ),
            speechLanguage: feedbackLanguage || userLanguage || 'en',
            speechText:
              typeof (analysis as Correction).correctedSentence === 'string'
                ? (analysis as Correction).correctedSentence
                : typeof payload?.original === 'string'
                  ? payload.original.trim()
                  : '',
          },
        ],
      }
    }

    const scaledText = typeof payload?.scaledText === 'string' ? payload.scaledText.trim() : ''
    if (!scaledText) {
      throw new Error('Failed to process audio')
    }

    const levelValue = payload?.targetLevel
    const parsedTargetLevel: ProficiencyLevel =
      levelValue === 'beginner' || levelValue === 'intermediate' || levelValue === 'advanced'
        ? levelValue
        : targetLevel

    const result: ScaleResult = {
      original: typeof payload?.original === 'string' ? payload.original : '',
      scaledText,
      targetLevel: parsedTargetLevel,
      originalLevel: typeof payload?.originalLevel === 'string' ? payload.originalLevel : 'unknown',
      wasScaled: typeof payload?.wasScaled === 'boolean' ? payload.wasScaled : false,
      changes: Array.isArray(payload?.changes)
        ? payload.changes.filter((item): item is string => typeof item === 'string')
        : [],
    }

    return {
      userText: result.original,
      assistantReplies: [
        {
          content: formatScaleReply(result),
          speechLanguage: userLanguage || 'en',
          speechText: result.scaledText || result.original,
        },
      ],
    }
  }

  async function handleSubmitText() {
    const inputText = text.trim()
    if (!inputText || isInteractionLocked) {
      return
    }

    setCurrentError('')
    setIsFeatureMenuOpen(false)
    setText('')

    const userMessage: PlaygroundMessage = {
      id: createMessageId(),
      role: 'user',
      content: inputText,
      created_at: new Date().toISOString(),
    }

    setMessages((prev) => [...prev, userMessage])
    setIsResponding(true)

    try {
      const result = await executeTextFeature(inputText)
      const replies = result.assistantReplies.length
        ? result.assistantReplies
        : [
          {
            content: 'No response generated.',
            speechLanguage: userLanguage || 'en',
          } satisfies AssistantReply,
        ]
      const assistantEntries = replies.map((reply) => ({
        id: createMessageId(),
        reply,
      }))

      setMessages((prev) => [
        ...prev,
        ...assistantEntries.map((entry) => ({
          id: entry.id,
          role: 'assistant' as const,
          content: entry.reply.content,
          created_at: new Date().toISOString(),
          speechLanguage: entry.reply.speechLanguage,
          speechText: entry.reply.speechText,
        })),
      ])

      for (const entry of assistantEntries) {
        if (entry.reply.autoPlay && entry.reply.content.trim().length > 0) {
          await toggleSpeech({
            messageKey: entry.id,
            text: entry.reply.speechText || entry.reply.content,
            language: entry.reply.speechLanguage,
            rate: 0,
          })
        }
      }
    } catch (error) {
      console.error('[Playground] Text submit failed:', error)
      setCurrentError(error instanceof Error ? error.message : 'Failed to process request')
    } finally {
      setIsResponding(false)
    }
  }

  async function submitComposerAudio(blob: Blob) {
    if (blob.size === 0) {
      setCurrentError('Recorded audio is empty. Please try again.')
      return
    }

    setCurrentError('')

    const pendingMessageId = createMessageId()
    const audioUrl = URL.createObjectURL(blob)
    audioUrlRegistryRef.current.add(audioUrl)

    const pendingMessage: PlaygroundMessage = {
      id: pendingMessageId,
      role: 'user',
      content: '',
      created_at: new Date().toISOString(),
      audio_url: audioUrl,
      transcription_status: 'processing',
    }

    setMessages((prev) => [...prev, pendingMessage])
    setIsComposerSubmittingAudio(true)
    setIsResponding(true)

    try {
      const result = await executeAudioFeature(blob)
      const replies = result.assistantReplies.length
        ? result.assistantReplies
        : [
          {
            content: 'No response generated.',
            speechLanguage: userLanguage || 'en',
          } satisfies AssistantReply,
        ]
      const assistantEntries = replies.map((reply) => ({
        id: createMessageId(),
        reply,
      }))

      setMessages((prev) => [
        ...prev.map((message) =>
          message.id === pendingMessageId
            ? {
              ...message,
              content: result.userText,
              transcription_status: 'ready' as const,
            }
            : message
        ),
        ...assistantEntries.map((entry) => ({
          id: entry.id,
          role: 'assistant' as const,
          content: entry.reply.content,
          created_at: new Date().toISOString(),
          speechLanguage: entry.reply.speechLanguage,
          speechText: entry.reply.speechText,
        })),
      ])

      for (const entry of assistantEntries) {
        if (entry.reply.autoPlay && entry.reply.content.trim().length > 0) {
          await toggleSpeech({
            messageKey: entry.id,
            text: entry.reply.speechText || entry.reply.content,
            language: entry.reply.speechLanguage,
            rate: 0,
          })
        }
      }
    } catch (error) {
      console.error('[Playground] Audio submit failed:', error)
      setMessages((prev) =>
        prev.map((message) =>
          message.id === pendingMessageId
            ? {
              ...message,
              transcription_status: 'failed',
            }
            : message
        )
      )
      setCurrentError(error instanceof Error ? error.message : 'Failed to process audio')
    } finally {
      setIsComposerSubmittingAudio(false)
      setIsResponding(false)
    }
  }

  async function startComposerRecording() {
    if (isInteractionLocked) {
      return
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      composerStreamRef.current = stream
      const mediaRecorder = new MediaRecorder(stream, {
        mimeType: 'audio/webm;codecs=opus',
      })

      composerRecorderRef.current = mediaRecorder
      composerAudioChunksRef.current = []
      setCurrentError('')

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          composerAudioChunksRef.current.push(event.data)
        }
      }

      mediaRecorder.onstop = async () => {
        const recordedBlob = new Blob(composerAudioChunksRef.current, { type: 'audio/webm' })
        stream.getTracks().forEach((track) => track.stop())
        composerStreamRef.current = null

        try {
          await submitComposerAudio(recordedBlob)
        } finally {
          setComposerRecordingTime(0)
          composerAudioChunksRef.current = []
        }
      }

      mediaRecorder.start()
      setIsComposerRecording(true)
      setComposerRecordingTime(0)

      composerTimerRef.current = setInterval(() => {
        setComposerRecordingTime((prev) => prev + 1)
      }, 1000)
    } catch (error) {
      console.error('[Playground] Failed to start recording:', error)
      setCurrentError('Failed to access microphone. Please check permissions.')
    }
  }

  function stopComposerRecording() {
    if (composerRecorderRef.current && isComposerRecording) {
      composerRecorderRef.current.stop()
      setIsComposerRecording(false)
      if (composerTimerRef.current) {
        clearInterval(composerTimerRef.current)
        composerTimerRef.current = null
      }
    }
  }

  function formatTime(seconds: number): string {
    const mins = Math.floor(seconds / 60)
    const secs = Math.floor(seconds % 60)
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`
  }

  function exitFocusedCorrectionMode() {
    clearFocusedCorrection()
    setFocusedCorrection(null)
    router.replace('/play/correction')
  }

  return (
    <div className="flex h-full flex-col overflow-hidden bg-gradient-to-b from-gray-50 to-gray-100">
      <div className="mx-auto flex w-full max-w-5xl flex-1 min-h-0 flex-col px-4 pt-3">
        <div className="mb-2">
          <h1 className="text-2xl font-semibold text-gray-900">Playground</h1>
        </div>

        {isFocusedCorrectionMode && (
          <div className="mb-3 flex items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-800">
            <span>Focused correction explanation from {focusedCorrection.source}.</span>
            <button
              type="button"
              onClick={exitFocusedCorrectionMode}
              className="rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-medium text-amber-700 hover:bg-amber-100"
            >
              Back to tool
            </button>
          </div>
        )}

        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain scrollbar-slim pb-8">
          <div className="space-y-4 pb-4">
            {messages.length === 0 ? (
              <div className="flex h-full min-h-[320px] items-center justify-center" data-testid="playground-empty">
                <div className="text-center">
                  <p className="text-[20px] text-gray-500">play with language tools in chat mode</p>
                </div>
              </div>
            ) : (
              messages.map((message) => {
                const isUser = message.role === 'user'
                const isVoiceMessage = Boolean(message.audio_url)
                const transcriptionStatus = message.transcription_status || 'ready'
                const canToggleTranscript =
                  isVoiceMessage &&
                  transcriptionStatus === 'ready' &&
                  message.content.trim().length > 0
                const isTranscriptVisible = voiceTranscriptVisibility[message.id] ?? false
                const isSpeechLoading = loadingSpeechMessageId === message.id
                const isSpeechPlaying = playingSpeechMessageId === message.id

                return (
                  <div
                    key={message.id}
                    className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}
                    data-testid="playground-message"
                  >
                    <div className={`flex max-w-[80%] flex-col ${isUser ? 'items-end' : 'items-start'}`}>
                      <div
                        className={`w-fit max-w-full rounded-2xl px-4 py-2 ${isUser ? 'bg-azure text-white' : 'bg-gray-200 text-gray-900'
                          }`}
                      >
                        {isVoiceMessage && message.audio_url ? (
                          <>
                            <VoiceMessagePlayer
                              src={message.audio_url}
                              isOwn={isUser}
                              timestampLabel={formatMessageTime(message.created_at)}
                              canToggleTranscript={canToggleTranscript}
                              isTranscriptVisible={isTranscriptVisible}
                              onToggleTranscript={
                                canToggleTranscript
                                  ? () =>
                                    setVoiceTranscriptVisibility((prev) => ({
                                      ...prev,
                                      [message.id]: !isTranscriptVisible,
                                    }))
                                  : undefined
                              }
                            />

                            {transcriptionStatus === 'processing' && (
                              <p className={`mt-2 text-xs ${isUser ? 'text-white/80' : 'text-gray-500'}`}>
                                Transcribing...
                              </p>
                            )}

                            {transcriptionStatus === 'failed' && (
                              <p className={`mt-2 text-xs ${isUser ? 'text-red-200' : 'text-red-600'}`}>
                                Transcription failed.
                              </p>
                            )}

                            {isTranscriptVisible && message.content.trim() && (
                              <p
                                className={`mt-2 break-words whitespace-pre-wrap text-sm ${isUser ? 'text-white' : 'text-gray-900'
                                  }`}
                              >
                                {message.content}
                              </p>
                            )}
                          </>
                        ) : (
                          <>
                            {isUser ? (
                              <p className="break-words whitespace-pre-wrap">{message.content}</p>
                            ) : (
                              <MarkdownMessage content={message.content} className="text-sm" />
                            )}

                            <div className="mt-1 flex justify-end">
                              <span className="inline-flex items-center gap-1.5">
                                {!isUser && message.content.trim().length > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      void toggleSpeech({
                                        messageKey: message.id,
                                        text: message.speechText || message.content,
                                        language: message.speechLanguage || targetLanguage,
                                        rate: 0,
                                      })
                                    }}
                                    disabled={isSpeechLoading}
                                    aria-label={isSpeechPlaying ? 'Stop reading aloud' : 'Read aloud'}
                                    title={
                                      isSpeechLoading
                                        ? 'Loading speech...'
                                        : isSpeechPlaying
                                          ? 'Stop reading aloud'
                                          : 'Read aloud'
                                    }
                                    className="flex h-6 w-6 items-center justify-center rounded-full text-gray-600 transition-colors hover:bg-gray-300 dark:text-gray-900/75 dark:hover:bg-gray-700/40 disabled:cursor-not-allowed disabled:text-gray-400 dark:disabled:text-gray-600"
                                  >
                                    {isSpeechLoading ? (
                                      <svg className="h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none">
                                        <circle
                                          cx="12"
                                          cy="12"
                                          r="10"
                                          stroke="currentColor"
                                          strokeWidth="3"
                                          className="opacity-30"
                                        />
                                        <path
                                          d="M22 12a10 10 0 00-10-10"
                                          stroke="currentColor"
                                          strokeWidth="3"
                                          strokeLinecap="round"
                                        />
                                      </svg>
                                    ) : isSpeechPlaying ? (
                                      <svg className="h-4 w-4 fill-current" viewBox="0 0 24 24">
                                        <rect x="6" y="5" width="4" height="14" rx="1" />
                                        <rect x="14" y="5" width="4" height="14" rx="1" />
                                      </svg>
                                    ) : (
                                      <svg className="h-4 w-4 fill-current" viewBox="0 0 24 24">
                                        <path d="M14.5 3.4a1 1 0 00-1.08.15L8.8 7H5a1 1 0 00-1 1v8a1 1 0 001 1h3.8l4.62 3.45A1 1 0 0015 19.6V4.4a1 1 0 00-.5-1zM18.7 8.3a1 1 0 011.4 0 5.2 5.2 0 010 7.4 1 1 0 11-1.4-1.42 3.2 3.2 0 000-4.56 1 1 0 010-1.42z" />
                                      </svg>
                                    )}
                                  </button>
                                )}
                                <span className="text-xs opacity-75 whitespace-nowrap text-right">
                                  {formatMessageTime(message.created_at)}
                                </span>
                              </span>
                            </div>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                )
              })
            )}

            {isResponding && (
              <div className="flex justify-start">
                <div className="max-w-[80%] rounded-2xl px-4 py-2 bg-gray-200 text-gray-900">
                  <p className="text-sm italic text-gray-600">Thinking...</p>
                </div>
              </div>
            )}

            <div ref={messagesEndRef} className="h-4" />
          </div>
        </div>
      </div>

      <div>
        <div className="mx-auto max-w-5xl px-4 pt-2 pb-4">
          <div className="mb-3 mx-auto w-full max-w-2xl">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-start">
              <div ref={featureMenuRef} className="relative w-full sm:w-auto sm:min-w-[250px]">
                <button
                  type="button"
                  onClick={() => setIsFeatureMenuOpen((prev) => !prev)}
                  className={`flex w-full items-center justify-between rounded-2xl border bg-white px-4 py-2.5 text-left shadow-sm transition-colors ${isFeatureMenuOpen ? 'border-azure' : 'border-gray-200 hover:border-gray-300'
                    }`}
                  aria-haspopup="menu"
                  aria-expanded={isFeatureMenuOpen}
                  data-testid="playground-feature-trigger"
                >
                  <span className="flex items-center gap-2">
                    <span className={isFeatureMenuOpen ? 'text-azure' : 'text-gray-600'}>
                      {activeFeatureOption.icon}
                    </span>
                    <span className="text-sm font-semibold text-gray-900">{activeFeatureOption.label}</span>
                  </span>
                  <svg
                    className={`h-4 w-4 transition-transform ${isFeatureMenuOpen ? 'rotate-180 text-azure' : 'text-gray-500'
                      }`}
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                  </svg>
                </button>

                {isFeatureMenuOpen && (
                  <div className="absolute bottom-full left-0 right-0 z-30 mb-2 rounded-2xl border border-gray-200 bg-white p-1.5 shadow-lg">
                    {FEATURE_OPTIONS.map((feature) => {
                      const isActive = feature.key === activeFeature
                      return (
                        <Link
                          key={feature.key}
                          href={`/play/${feature.key}`}
                          replace
                          onClick={() => {
                            setIsFeatureMenuOpen(false)
                            refocusInput()
                          }}
                          data-testid={`playground-feature-${feature.key}`}
                          aria-current={isActive ? 'page' : undefined}
                          className={`flex items-center gap-2 rounded-xl px-3 py-2 text-sm transition-colors ${isActive ? 'bg-azure text-white shadow-sm' : 'text-gray-700 hover:bg-gray-100'
                            }`}
                        >
                          <span className={isActive ? 'text-white' : 'text-gray-600'}>{feature.icon}</span>
                          <span className="font-medium">{feature.label}</span>
                          {isActive && (
                            <svg className="ml-auto h-4 w-4 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                            </svg>
                          )}
                        </Link>
                      )
                    })}
                  </div>
                )}
              </div>

              {activeFeature === 'translate' && (
                <div className="w-full sm:w-auto sm:min-w-[230px]">
                  <div className="flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-3 py-2 shadow-sm">
                    <label
                      htmlFor="play-translate-language"
                      className="whitespace-nowrap text-xs font-semibold uppercase tracking-wide text-gray-500"
                    >
                      Translate to
                    </label>
                    <select
                      id="play-translate-language"
                      value={targetLanguage}
                      onChange={(e) => {
                        setTargetLanguage(e.target.value)
                        refocusInput()
                      }}
                      className="w-full rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-azure"
                    >
                      {LANGUAGES.map((lang) => (
                        <option key={lang.code} value={lang.code}>
                          {lang.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              {activeFeature === 'correction' && (
                <div className="w-full sm:w-auto sm:min-w-[230px]">
                  <div className="flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-3 py-2 shadow-sm">
                    <label
                      htmlFor="play-feedback-language"
                      className="whitespace-nowrap text-xs font-semibold uppercase tracking-wide text-gray-500"
                    >
                      Feedback language
                    </label>
                    <select
                      id="play-feedback-language"
                      value={feedbackLanguage}
                      onChange={(e) => {
                        setFeedbackLanguage(e.target.value)
                        refocusInput()
                      }}
                      className="w-full rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-azure"
                    >
                      {LANGUAGES.map((lang) => (
                        <option key={lang.code} value={lang.code}>
                          {lang.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              {activeFeature === 'scale' && (
                <div className="w-full sm:w-auto sm:min-w-[230px]">
                  <div className="flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-3 py-2 shadow-sm">
                    <label
                      htmlFor="play-target-level"
                      className="whitespace-nowrap text-xs font-semibold uppercase tracking-wide text-gray-500"
                    >
                      Target level
                    </label>
                    <select
                      id="play-target-level"
                      value={targetLevel}
                      onChange={(e) => {
                        setTargetLevel(e.target.value as ProficiencyLevel)
                        refocusInput()
                      }}
                      className="w-full rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-azure"
                    >
                      {(Object.keys(LEVEL_INFO) as ProficiencyLevel[]).map((level) => (
                        <option key={level} value={level}>
                          {LEVEL_INFO[level].label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              {activeFeature === 'tts' && (
                <div className="w-full sm:w-auto sm:min-w-[230px]">
                  <div className="flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-3 py-2 shadow-sm">
                    <label
                      htmlFor="play-tts-language"
                      className="whitespace-nowrap text-xs font-semibold uppercase tracking-wide text-gray-500"
                    >
                      Speech language
                    </label>
                    <select
                      id="play-tts-language"
                      value={targetLanguage}
                      onChange={(e) => {
                        setTargetLanguage(e.target.value)
                        refocusInput()
                      }}
                      className="w-full rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-azure"
                    >
                      {LANGUAGES.map((lang) => (
                        <option key={lang.code} value={lang.code}>
                          {lang.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}
            </div>
          </div>

          {isComposerRecording && (
            <div className="mb-2 flex items-center justify-between rounded-lg bg-red-50 p-2">
              <div className="flex items-center gap-2">
                <div className="h-3 w-3 animate-pulse rounded-full bg-red-500"></div>
                <span className="text-sm font-medium text-red-600">
                  Recording... {formatTime(composerRecordingTime)}
                </span>
              </div>
              <button
                type="button"
                onClick={stopComposerRecording}
                className="rounded bg-red-600 px-3 py-1 text-sm text-white hover:bg-red-700"
              >
                Stop
              </button>
            </div>
          )}

          {isComposerSubmittingAudio && (
            <div className="mb-2 flex items-center gap-2 rounded-lg bg-gray-100 p-2">
              <div className="h-4 w-4 animate-spin rounded-full border-2 border-azure border-t-transparent"></div>
              <span className="text-sm text-gray-600">Processing audio...</span>
            </div>
          )}

          <form
            onSubmit={(event) => {
              event.preventDefault()
              void handleSubmitText()
            }}
            className="flex items-center justify-center gap-2"
          >
            <button
              type="button"
              onClick={isComposerRecording ? stopComposerRecording : () => void startComposerRecording()}
              disabled={isResponding || isComposerSubmittingAudio}
              className={`flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full ${isComposerRecording
                ? 'bg-red-600 text-white hover:bg-red-700'
                : activeFeature === 'stt'
                  ? 'bg-azure text-white shadow-sm hover:bg-azure/90'
                  : 'bg-gray-200 text-gray-700 hover:bg-azure-hover-lift hover:text-white no-hover-dim'
                } disabled:bg-gray-400`}
              title={isComposerRecording ? 'Stop recording' : 'Record voice message'}
            >
              {isComposerRecording ? (
                <svg className="h-5 w-5" fill="currentColor" viewBox="0 0 24 24">
                  <rect x="6" y="6" width="12" height="12" rx="2" />
                </svg>
              ) : (
                <svg className="h-5 w-5" fill="currentColor" viewBox="0 0 20 20">
                  <path
                    fillRule="evenodd"
                    d="M7 4a3 3 0 016 0v4a3 3 0 11-6 0V4zm4 10.93A7.001 7.001 0 0017 8a1 1 0 10-2 0A5 5 0 015 8a1 1 0 00-2 0 7.001 7.001 0 006 6.93V17H6a1 1 0 100 2h8a1 1 0 100-2h-3v-2.07z"
                    clipRule="evenodd"
                  />
                </svg>
              )}
            </button>

            <textarea
              value={text}
              onChange={(event) => {
                if (isFeatureMenuOpen) {
                  setIsFeatureMenuOpen(false)
                }
                setText(event.target.value)
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault()
                  void handleSubmitText()
                }
              }}
              placeholder="hello frende..."
              disabled={isInteractionLocked}
              rows={1}
              ref={inputRef}
              autoFocus
              onFocus={() => setIsInputFocused(true)}
              onBlur={() => setIsInputFocused(false)}
              data-testid="playground-input"
              className="flex-1 max-w-2xl min-h-12 max-h-[120px] resize-none rounded-full border-2 px-5 py-3 leading-5 focus:outline-none focus:ring-2 focus:ring-azure"
              style={{ borderColor: isInputFocused ? 'var(--azure-blue)' : 'var(--color-gray-400)' }}
            />

            <button
              type="submit"
              disabled={!text.trim() || isInteractionLocked}
              data-testid="playground-action"
              className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full bg-azure text-white hover:bg-azure/90 disabled:bg-gray-400"
            >
              {isResponding ? (
                <div className="h-5 w-5 animate-spin rounded-full border-2 border-white border-t-transparent" />
              ) : activeFeature === 'tts' ? (
                <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M11 5L6 9H3v6h3l5 4V5zm4.5 3.5a5 5 0 010 7"
                  />
                </svg>
              ) : (
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 4.5L21 12m0 0l-7.5 7.5M21 12H3" />
                </svg>
              )}
            </button>
          </form>

          {currentError && (
            <div className="mt-2 rounded-lg bg-red-50 p-2 text-sm text-red-600">
              {currentError}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
