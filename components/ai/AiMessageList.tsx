'use client'

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { AiChatMessage } from '@/types/database'
import { type AiChatMessageCorrection } from '@/types/correction'
import useEdgeTtsPlayer from '@/hooks/useEdgeTtsPlayer'
import { getAiMessageCache, setAiMessageCache } from '@/lib/chat/aiMessageCache'
import CorrectionSummary from '@/components/correction/CorrectionSummary'
import CorrectionDetailsModal from '@/components/correction/CorrectionDetailsModal'
import MarkdownMessage from '@/components/ai/MarkdownMessage'
import VoiceMessagePlayer from '@/components/chat/VoiceMessagePlayer'
import { type PendingAiAudioMessage } from '@/components/ai/AiMessageInput'
import {
  analysisFromStoredCorrection,
  fetchAiMessageCorrections,
  upsertAiMessageCorrection,
} from '@/lib/corrections/client'

type AiChatMessageRow = AiChatMessage & {
  audio_path?: string | null
  transcription_status?: 'processing' | 'ready' | 'failed' | null
  client_audio_id?: string | null
}

type DisplayItem =
  | { kind: 'pending'; key: string; createdAt: string; pending: PendingAiAudioMessage }
  | { kind: 'message'; key: string; createdAt: string; message: AiChatMessageRow }

type StreamingAssistantMessage = {
  content: string
  status: 'streaming' | 'error'
  errorMessage?: string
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

function toTimestamp(value: string): number {
  const parsed = Date.parse(value)
  return Number.isFinite(parsed) ? parsed : 0
}

export default function AiMessageList({
  sessionId,
  userId,
  feedbackLanguage = 'en',
  autoCorrectionEnabled = true,
  isResponding,
  refreshKey = 0,
  defaultSpeechLanguage = 'en',
  defaultSpeechVoice,
  defaultSpeechRate = 0,
  onHasMessagesChange,
  pendingUserAudioMessages = [],
  streamingAssistant = null,
}: {
  sessionId: string
  userId: string
  feedbackLanguage?: string
  autoCorrectionEnabled?: boolean
  isResponding: boolean
  refreshKey?: number
  defaultSpeechLanguage?: string
  defaultSpeechVoice?: string | null
  defaultSpeechRate?: number | null
  onHasMessagesChange?: (hasMessages: boolean) => void
  pendingUserAudioMessages?: PendingAiAudioMessage[]
  streamingAssistant?: StreamingAssistantMessage | null
}) {
  const [messages, setMessages] = useState<AiChatMessageRow[]>([])
  const [corrections, setCorrections] = useState<Record<string, AiChatMessageCorrection>>({})
  const [audioUrls, setAudioUrls] = useState<Record<string, string>>({})
  const [voiceTranscriptVisibility, setVoiceTranscriptVisibility] = useState<Record<string, boolean>>(
    {}
  )
  const [openCorrectionDetail, setOpenCorrectionDetail] = useState<{
    originalText: string
    analysis: ReturnType<typeof analysisFromStoredCorrection>
  } | null>(null)
  const scrollContainerRef = useRef<HTMLDivElement>(null)
  const messageIdSetRef = useRef<Set<string>>(new Set())
  const processedCorrectionsRef = useRef<Set<string>>(new Set())
  const sessionOpenedAtRef = useRef<number>(0)
  const feedbackLanguageRef = useRef(feedbackLanguage)
  const autoCorrectionEnabledRef = useRef(autoCorrectionEnabled)
  const correctionsRef = useRef<Record<string, AiChatMessageCorrection>>({})
  const audioPathByMessageRef = useRef<Record<string, string>>({})
  const {
    loadingMessageId: loadingSpeechMessageId,
    playingMessageId: playingSpeechMessageId,
    toggleSpeech,
  } = useEdgeTtsPlayer()

  useEffect(() => {
    feedbackLanguageRef.current = feedbackLanguage || 'en'
  }, [feedbackLanguage])

  useEffect(() => {
    autoCorrectionEnabledRef.current = autoCorrectionEnabled
  }, [autoCorrectionEnabled])

  useEffect(() => {
    messageIdSetRef.current = new Set(messages.map((message) => message.id))
  }, [messages])

  useEffect(() => {
    correctionsRef.current = corrections
  }, [corrections])

  const queueMissingCorrections = useCallback((messagesToCheck: AiChatMessageRow[]) => {
    if (!autoCorrectionEnabledRef.current) {
      return
    }

    messagesToCheck.forEach((message) => {
      if (message.role !== 'user' || !message.content.trim()) {
        return
      }

      if (correctionsRef.current[message.id] || processedCorrectionsRef.current.has(message.id)) {
        return
      }

      processedCorrectionsRef.current.add(message.id)

      void upsertAiMessageCorrection({
        aiMessageId: message.id,
        userId,
        text: message.content,
        feedbackLanguage: feedbackLanguageRef.current || 'en',
        source: 'AiMessageList.queueMissingCorrections',
      })
        .then((correction) => {
          if (!correction) return
          setCorrections((prev) => ({
            ...prev,
            [message.id]: correction,
          }))
        })
        .catch((error) => {
          processedCorrectionsRef.current.delete(message.id)
          console.error('[AiMessageList] Failed to create correction:', error)
        })
    })
  }, [userId])

  useEffect(() => {
    sessionOpenedAtRef.current = Date.now()
    const cached = getAiMessageCache(sessionId)
    const timer = setTimeout(() => {
      setMessages((cached?.messages ?? []) as AiChatMessageRow[])
      processedCorrectionsRef.current.clear()
      setCorrections({})
      setAudioUrls({})
      setVoiceTranscriptVisibility({})
      audioPathByMessageRef.current = {}
    }, 0)
    return () => {
      clearTimeout(timer)
    }
  }, [sessionId])

  useEffect(() => {
    const supabase = createClient()

    const channel = supabase
      .channel(`ai-chat-messages:${sessionId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'ai_chat_messages',
          filter: `session_id=eq.${sessionId}`,
        },
        (payload) => {
          const newMessage = payload.new as AiChatMessageRow
          if (newMessage.role === 'user') {
            queueMissingCorrections([newMessage])
          }
          setMessages((prev) => {
            if (prev.some((msg) => msg.id === newMessage.id)) {
              return prev
            }
            const next = [...prev, newMessage].sort(
              (a, b) => toTimestamp(a.created_at) - toTimestamp(b.created_at)
            )
            setAiMessageCache(sessionId, next, { isComplete: true })
            return next
          })
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'ai_chat_messages',
          filter: `session_id=eq.${sessionId}`,
        },
        (payload) => {
          const updatedMessage = payload.new as AiChatMessageRow
          if (updatedMessage.role === 'user' && updatedMessage.content.trim()) {
            queueMissingCorrections([updatedMessage])
          }
          setMessages((prev) => {
            const index = prev.findIndex((message) => message.id === updatedMessage.id)
            if (index === -1) {
              const next = [...prev, updatedMessage].sort(
                (a, b) => toTimestamp(a.created_at) - toTimestamp(b.created_at)
              )
              setAiMessageCache(sessionId, next, { isComplete: true })
              return next
            }
            const next = [...prev]
            next[index] = updatedMessage
            setAiMessageCache(sessionId, next, { isComplete: true })
            return next
          })
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'ai_chat_message_corrections',
          filter: `user_id=eq.${userId}`,
        },
        (payload) => {
          if (!autoCorrectionEnabledRef.current) {
            return
          }
          const row = payload.new as AiChatMessageCorrection
          if (!messageIdSetRef.current.has(row.ai_message_id)) {
            return
          }
          processedCorrectionsRef.current.add(row.ai_message_id)
          setCorrections((prev) => ({
            ...prev,
            [row.ai_message_id]: row,
          }))
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'ai_chat_message_corrections',
          filter: `user_id=eq.${userId}`,
        },
        (payload) => {
          if (!autoCorrectionEnabledRef.current) {
            return
          }
          const row = payload.new as AiChatMessageCorrection
          if (!messageIdSetRef.current.has(row.ai_message_id)) {
            return
          }
          processedCorrectionsRef.current.add(row.ai_message_id)
          setCorrections((prev) => ({
            ...prev,
            [row.ai_message_id]: row,
          }))
        }
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [sessionId, userId, queueMissingCorrections])

  useEffect(() => {
    const supabase = createClient()

    async function loadMessages() {
      const { data, error } = await supabase
        .from('ai_chat_messages')
        .select('*')
        .eq('session_id', sessionId)
        .order('created_at', { ascending: true })

      if (!error && data) {
        const nextMessages = data as AiChatMessageRow[]
        setMessages(nextMessages)
        setAiMessageCache(sessionId, nextMessages, { isComplete: true })

        const userMessageIds = nextMessages
          .filter((message) => message.role === 'user')
          .map((message) => message.id)

        if (autoCorrectionEnabled && userMessageIds.length > 0) {
          try {
            const existingCorrections = await fetchAiMessageCorrections({
              aiMessageIds: userMessageIds,
              userId,
            })
            Object.keys(existingCorrections).forEach((messageId) => {
              processedCorrectionsRef.current.add(messageId)
            })
            const validMessageIds = new Set(userMessageIds)
            setCorrections((prev) => {
              const kept = Object.entries(prev).reduce<Record<string, AiChatMessageCorrection>>(
                (acc, [messageId, correction]) => {
                  if (validMessageIds.has(messageId)) {
                    acc[messageId] = correction
                  }
                  return acc
                },
                {}
              )
              return {
                ...kept,
                ...existingCorrections,
              }
            })
          } catch (fetchError) {
            console.error('[AiMessageList] Failed to fetch corrections:', fetchError)
          }

          const liveSessionUserMessages = nextMessages.filter((message) => {
            if (message.role !== 'user' || !message.content.trim()) {
              return false
            }
            const createdAtMs = Date.parse(message.created_at)
            return Number.isFinite(createdAtMs) && createdAtMs >= sessionOpenedAtRef.current
          })
          if (liveSessionUserMessages.length > 0) {
            queueMissingCorrections(liveSessionUserMessages)
          }
        } else {
          setCorrections({})
        }
      }
    }

    loadMessages()
  }, [sessionId, refreshKey, userId, autoCorrectionEnabled, queueMissingCorrections])

  useEffect(() => {
    const supabase = createClient()
    const activeAudioPaths: Record<string, string> = {}
    messages.forEach((message) => {
      if (message.audio_path) {
        activeAudioPaths[message.id] = message.audio_path
      }
    })

    Object.keys(audioPathByMessageRef.current).forEach((messageId) => {
      if (!activeAudioPaths[messageId]) {
        delete audioPathByMessageRef.current[messageId]
      }
    })

    let cancelled = false
    async function signAudioUrls() {
      for (const message of messages) {
        if (!message.audio_path) {
          continue
        }

        if (audioPathByMessageRef.current[message.id] === message.audio_path) {
          continue
        }

        const { data, error } = await supabase.storage
          .from('voice-messages')
          .createSignedUrl(message.audio_path, 60 * 60)

        if (cancelled) {
          return
        }

        if (error || !data?.signedUrl) {
          console.error('[AiMessageList] Failed to create signed AI audio URL:', message.id, error)
          continue
        }

        audioPathByMessageRef.current[message.id] = message.audio_path
        setAudioUrls((prev) => ({
          ...prev,
          [message.id]: data.signedUrl,
        }))
      }
    }

    void signAudioUrls()
    return () => {
      cancelled = true
    }
  }, [messages])

  const hasStreamingAssistant = streamingAssistant !== null
  const streamingContentLength = streamingAssistant?.content.length ?? 0

  useLayoutEffect(() => {
    if (messages.length === 0 && pendingUserAudioMessages.length === 0 && !isResponding && !hasStreamingAssistant) {
      return
    }
    const container = scrollContainerRef.current
    if (!container) return
    container.scrollTo({ top: container.scrollHeight, behavior: 'auto' })
  }, [
    messages.length,
    pendingUserAudioMessages.length,
    isResponding,
    hasStreamingAssistant,
    streamingContentLength,
    streamingAssistant?.status,
  ])

  useEffect(() => {
    onHasMessagesChange?.(messages.length > 0 || pendingUserAudioMessages.length > 0)
  }, [messages.length, pendingUserAudioMessages.length, onHasMessagesChange])

  function openCorrectionExplanation(correction: AiChatMessageCorrection, fallbackOriginalText: string) {
    setOpenCorrectionDetail({
      originalText: correction.original_text || fallbackOriginalText,
      analysis: analysisFromStoredCorrection(correction),
    })
  }

  const persistedClientAudioIds = new Set(
    messages
      .map((message) => message.client_audio_id)
      .filter((value): value is string => typeof value === 'string' && value.length > 0)
  )

  const visiblePendingAudio = pendingUserAudioMessages.filter(
    (pending) => !persistedClientAudioIds.has(pending.clientAudioId)
  )

  const displayItems: DisplayItem[] = [
    ...messages.map((message) => ({
      kind: 'message' as const,
      key: `message-${message.id}`,
      createdAt: message.created_at,
      message,
    })),
    ...visiblePendingAudio.map((pending) => ({
      kind: 'pending' as const,
      key: `pending-${pending.clientAudioId}`,
      createdAt: pending.createdAt,
      pending,
    })),
  ].sort((a, b) => toTimestamp(a.createdAt) - toTimestamp(b.createdAt))

  return (
    <div
      ref={scrollContainerRef}
      className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 pt-4 space-y-4 scrollbar-slim"
    >
      {displayItems.length === 0 && (
        <div className="flex items-center justify-center h-32 text-gray-500 text-sm">
          No messages yet. Start the conversation!
        </div>
      )}

      {displayItems.map((item) => {
        if (item.kind === 'pending') {
          return (
            <div key={item.key} className="flex justify-end">
              <div className="flex max-w-[80%] flex-col items-end">
                <div className="w-fit max-w-full rounded-lg px-4 py-2 bg-azure text-white">
                  <VoiceMessagePlayer
                    src={item.pending.audioUrl}
                    isOwn
                    timestampLabel={formatMessageTime(item.pending.createdAt)}
                  />
                  <p className="mt-2 text-xs text-white/80">Transcribing...</p>
                </div>
              </div>
            </div>
          )
        }

        const message = item.message
        const isUser = message.role === 'user'
        const isVoiceMessage = Boolean(message.audio_path)
        const voiceUrl = isVoiceMessage ? audioUrls[message.id] : null
        const transcriptionStatus = message.transcription_status || 'ready'
        const canToggleTranscript =
          isVoiceMessage &&
          transcriptionStatus === 'ready' &&
          message.content.trim().length > 0
        const isTranscriptVisible = voiceTranscriptVisibility[message.id] ?? false
        const isSpeechLoading = loadingSpeechMessageId === message.id
        const isSpeechPlaying = playingSpeechMessageId === message.id
        const correction = isUser && autoCorrectionEnabled ? corrections[message.id] : undefined
        const correctionAnalysis = correction
          ? analysisFromStoredCorrection(correction)
          : null

        return (
          <div key={item.key} className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}>
            <div className={`flex max-w-[80%] flex-col ${isUser ? 'items-end' : 'items-start'}`}>
              <div
                className={`w-fit max-w-full rounded-lg px-4 py-2 ${
                  isUser ? 'bg-azure text-white' : 'bg-gray-200 text-gray-900'
                } group`}
              >
                {isVoiceMessage ? (
                  <>
                    {voiceUrl ? (
                      <VoiceMessagePlayer
                        src={voiceUrl}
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
                    ) : (
                      <p className={`text-xs ${isUser ? 'text-white/80' : 'text-gray-500'}`}>
                        Loading audio...
                      </p>
                    )}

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
                        className={`mt-2 break-words whitespace-pre-wrap text-sm ${
                          isUser ? 'text-white' : 'text-gray-900'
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
                        {message.content.trim().length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              void toggleSpeech({
                                messageKey: message.id,
                                text: message.content,
                                language: defaultSpeechLanguage,
                                voice: defaultSpeechVoice || undefined,
                                rate: defaultSpeechRate ?? 0,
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
                            className={`flex h-6 w-6 items-center justify-center rounded-full transition-colors disabled:cursor-not-allowed ${
                              isUser
                                ? 'text-white/75 hover:bg-white/20 disabled:text-white/50'
                                : 'text-gray-600 hover:bg-gray-300 dark:text-gray-900/75 dark:hover:bg-gray-700/40 disabled:text-gray-400 dark:disabled:text-gray-600'
                            }`}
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

              {isUser && correction && correctionAnalysis && (
                <CorrectionSummary
                  analysis={correctionAnalysis}
                  originalText={correction.original_text || message.content}
                  align="right"
                  onOpenDetails={
                    correction.has_issues
                      ? () => openCorrectionExplanation(correction, message.content)
                      : undefined
                  }
                />
              )}
            </div>
          </div>
        )
      })}

      <CorrectionDetailsModal
        open={openCorrectionDetail !== null}
        onClose={() => setOpenCorrectionDetail(null)}
        analysis={openCorrectionDetail?.analysis || null}
        originalText={openCorrectionDetail?.originalText || ''}
        feedbackLanguage={feedbackLanguage}
      />

      {streamingAssistant && (
        <div className="flex justify-start">
          <div className="flex max-w-[80%] flex-col items-start">
            <div className="w-fit max-w-full rounded-lg px-4 py-2 bg-gray-200 text-gray-900">
              {streamingAssistant.content.trim().length > 0 ? (
                <MarkdownMessage content={streamingAssistant.content} className="text-sm" />
              ) : streamingAssistant.status === 'error' ? (
                <p className="text-sm text-red-600">
                  {streamingAssistant.errorMessage || 'Response interrupted.'}
                </p>
              ) : (
                <p className="text-sm italic text-gray-600">Thinking...</p>
              )}
              {streamingAssistant.status === 'error' && streamingAssistant.content.trim().length > 0 && (
                <p className="mt-2 text-xs text-red-600">
                  {streamingAssistant.errorMessage || 'Response interrupted.'}
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {isResponding && !streamingAssistant && (
        <div className="flex justify-start">
          <div className="max-w-[80%] rounded-lg px-4 py-2 bg-gray-200 text-gray-900">
            <p className="text-sm italic text-gray-600">Thinking...</p>
          </div>
        </div>
      )}

      <div className="h-4" />
    </div>
  )
}
