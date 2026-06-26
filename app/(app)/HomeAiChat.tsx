'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { IBM_Plex_Mono } from 'next/font/google'
import TemporaryAiMessageList, { type TemporaryAiMessage } from '@/components/ai/TemporaryAiMessageList'
import TemporaryAiMessageInput from '@/components/ai/TemporaryAiMessageInput'
import CorrectionDetailsModal from '@/components/correction/CorrectionDetailsModal'
import { postJsonWithRetry } from '@/lib/ai/apiRequestQueue'
import { postJsonSse } from '@/lib/ai/sseClient'
import { createClient } from '@/lib/supabase/client'
import { type CorrectionAnalysis } from '@/types/correction'
import {
  requestCorrectionAnalysis,
} from '@/lib/corrections/client'

type TemporaryAiResponse = {
  content: string
}

type TemporaryAiAudioResponse = {
  userContent: string
  content: string
}

const ibmPlexMono = IBM_Plex_Mono({
  subsets: ['latin'],
  weight: ['400'],
})

function getPayloadString(payload: unknown, key: string): string {
  if (!payload || typeof payload !== 'object') {
    return ''
  }

  const candidate = payload as Record<string, unknown>
  const value = candidate[key]
  return typeof value === 'string' ? value : ''
}

function createMessageId() {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID()
  }
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`
}

export default function HomeAiChat() {
  const [messages, setMessages] = useState<TemporaryAiMessage[]>([])
  const [isResponding, setIsResponding] = useState(false)
  const [feedbackLanguage, setFeedbackLanguage] = useState('en')
  const [autoCorrectionEnabled, setAutoCorrectionEnabled] = useState(true)
  const [openCorrectionDetail, setOpenCorrectionDetail] = useState<{
    originalText: string
    analysis: CorrectionAnalysis
  } | null>(null)
  const audioUrlRegistryRef = useRef<Set<string>>(new Set())
  const supabase = useMemo(() => createClient(), [])

  useEffect(() => {
    const audioUrlRegistry = audioUrlRegistryRef.current
    return () => {
      audioUrlRegistry.forEach((audioUrl) => {
        URL.revokeObjectURL(audioUrl)
      })
      audioUrlRegistry.clear()
    }
  }, [])

  useEffect(() => {
    async function loadCorrectionPreferences() {
      const {
        data: { user },
      } = await supabase.auth.getUser()

      if (!user) return

      const { data: profile } = await supabase
        .from('profiles')
        .select('feedback_language, language_preference, auto_correction_enabled')
        .eq('id', user.id)
        .single()

      if (profile?.feedback_language || profile?.language_preference) {
        setFeedbackLanguage(profile.feedback_language || profile.language_preference || 'en')
      }

      if (typeof profile?.auto_correction_enabled === 'boolean') {
        setAutoCorrectionEnabled(profile.auto_correction_enabled)
      }
    }

    loadCorrectionPreferences()
  }, [supabase])

  async function runCorrectionForTemporaryMessage(messageId: string, text: string) {
    try {
      const analysis = await requestCorrectionAnalysis({
        text,
        feedbackLanguage,
        source: 'HomeAiChat.runCorrectionForTemporaryMessage',
      })

      setMessages((prev) =>
        prev.map((message) =>
          message.id === messageId
            ? {
                ...message,
                correction: {
                  status: 'ready',
                  analysis,
                },
              }
            : message
        )
      )
    } catch (correctionError) {
      console.error('[HomeAiChat] Failed to get correction:', correctionError)
      setMessages((prev) =>
        prev.map((message) =>
          message.id === messageId
            ? {
                ...message,
                correction: {
                  status: 'failed',
                },
              }
            : message
        )
      )
    }
  }

  async function handleSend(content: string): Promise<boolean> {
    const trimmed = content.trim()
    if (!trimmed || isResponding) return false

    const assistantMessageId = createMessageId()
    const userMessage: TemporaryAiMessage = {
      id: createMessageId(),
      role: 'user',
      content: trimmed,
      created_at: new Date().toISOString(),
      ...(autoCorrectionEnabled
        ? {
            correction: {
              status: 'pending' as const,
            },
          }
        : {}),
    }

    const nextMessages = [...messages, userMessage]
    const streamingAssistantMessage: TemporaryAiMessage = {
      id: assistantMessageId,
      role: 'assistant',
      content: '',
      created_at: new Date().toISOString(),
      streaming_status: 'streaming',
    }

    setMessages([...nextMessages, streamingAssistantMessage])
    setIsResponding(true)
    if (autoCorrectionEnabled) {
      void runCorrectionForTemporaryMessage(userMessage.id, trimmed)
    }

    let hasDelta = false
    let doneReceived = false
    let streamedContent = ''

    try {
      await postJsonSse(
        '/api/ai-chat/temporary',
        {
          messages: nextMessages.map((message) => ({
            role: message.role,
            content: message.content,
          })),
          stream: true,
        },
        (event, payload) => {
          if (event === 'delta') {
            const delta = getPayloadString(payload, 'text')
            if (!delta) {
              return
            }

            hasDelta = true
            streamedContent += delta
            setMessages((prev) =>
              prev.map((message) =>
                message.id === assistantMessageId
                  ? {
                      ...message,
                      content: message.content + delta,
                      streaming_status: 'streaming',
                    }
                  : message
              )
            )
            return
          }

          if (event === 'done') {
            const doneContent = getPayloadString(payload, 'content').trim()
            const finalContent = doneContent || streamedContent.trim()
            if (!finalContent) {
              throw new Error('Empty response from AI')
            }

            doneReceived = true
            setMessages((prev) =>
              prev.map((message) =>
                message.id === assistantMessageId
                  ? {
                      ...message,
                      content: finalContent,
                      streaming_status: undefined,
                    }
                  : message
              )
            )
            return
          }

          if (event === 'error') {
            const message = getPayloadString(payload, 'error')
            throw new Error(message || 'Failed to generate response')
          }
        }
      )

      if (!doneReceived) {
        const finalContent = streamedContent.trim()
        if (!finalContent) {
          throw new Error('Incomplete response from AI')
        }
        setMessages((prev) =>
          prev.map((message) =>
            message.id === assistantMessageId
              ? {
                  ...message,
                  content: finalContent,
                  streaming_status: undefined,
                }
              : message
          )
        )
      }

      return true
    } catch (err) {
      if (!hasDelta) {
        try {
          const response = await postJsonWithRetry<TemporaryAiResponse>(
            '/api/ai-chat/temporary',
            {
              messages: nextMessages.map((message) => ({
                role: message.role,
                content: message.content,
              })),
            },
            { source: 'HomeAiChat' }
          )

          const reply = response.content?.trim()
          if (!reply) {
            throw new Error('Empty response from AI')
          }

          setMessages((prev) =>
            prev.map((message) =>
              message.id === assistantMessageId
                ? {
                    ...message,
                    content: reply,
                    streaming_status: undefined,
                  }
                : message
            )
          )
          return true
        } catch (fallbackError) {
          console.error('[HomeAiChat] Failed to send message:', fallbackError)
          const message =
            fallbackError instanceof Error
              ? fallbackError.message
              : 'Frende AI is temporarily unavailable. Please try again later.'
          setMessages((prev) =>
            prev.map((current) =>
              current.id === assistantMessageId
                ? {
                    ...current,
                    content: message,
                    streaming_status: undefined,
                  }
                : current
            )
          )
          return false
        }
      }

      console.error('[HomeAiChat] Stream interrupted:', err)
      setMessages((prev) =>
        prev.map((message) =>
          message.id === assistantMessageId
            ? {
                ...message,
                streaming_status: 'error',
              }
            : message
        )
      )
      return false
    } finally {
      setIsResponding(false)
    }
  }

  async function handleSendAudio(audio: Blob): Promise<boolean> {
    if (audio.size === 0 || isResponding) return false

    const pendingMessageId = createMessageId()
    const audioUrl = URL.createObjectURL(audio)
    audioUrlRegistryRef.current.add(audioUrl)

    const pendingUserMessage: TemporaryAiMessage = {
      id: pendingMessageId,
      role: 'user',
      content: '',
      audio_url: audioUrl,
      transcription_status: 'processing',
      created_at: new Date().toISOString(),
    }

    setMessages((prev) => [...prev, pendingUserMessage])
    setIsResponding(true)

    try {
      const formData = new FormData()
      formData.append('audio', audio, 'voice.webm')
      formData.append(
        'messages',
        JSON.stringify(
          messages.map((message) => ({
            role: message.role,
            content: message.content,
          }))
        )
      )

      const response = await fetch('/api/ai-chat/temporary/audio', {
        method: 'POST',
        body: formData,
      })

      if (!response.ok) {
        const errorData = (await response.json().catch(() => null)) as { error?: string } | null
        throw new Error(errorData?.error || 'Failed to process audio message')
      }

      const payload = (await response.json()) as TemporaryAiAudioResponse
      const userContent = payload.userContent?.trim()
      const reply = payload.content?.trim()

      if (!userContent || !reply) {
        throw new Error('Empty response from AI')
      }

      const assistantMessage: TemporaryAiMessage = {
        id: createMessageId(),
        role: 'assistant',
        content: reply,
        created_at: new Date().toISOString(),
      }

      setMessages((prev) => [
        ...prev.map((message) =>
          message.id === pendingMessageId
            ? {
                ...message,
                content: userContent,
                transcription_status: 'ready' as const,
                ...(autoCorrectionEnabled
                  ? {
                      correction: {
                        status: 'pending' as const,
                      },
                    }
                  : {}),
              }
            : message
        ),
        assistantMessage,
      ])
      if (autoCorrectionEnabled) {
        void runCorrectionForTemporaryMessage(pendingMessageId, userContent)
      }

      return true
    } catch (err) {
      console.error('[HomeAiChat] Failed to send audio message:', err)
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
      const message =
        err instanceof Error
          ? err.message
          : 'Frende AI is temporarily unavailable. Please try again later.'
      setMessages((prev) => [
        ...prev,
        {
          id: createMessageId(),
          role: 'assistant',
          content: message,
          created_at: new Date().toISOString(),
        },
      ])
      return false
    } finally {
      setIsResponding(false)
    }
  }

  function openTemporaryCorrection(messageId: string) {
    if (!autoCorrectionEnabled) {
      return
    }

    const message = messages.find((item) => item.id === messageId)
    if (!message || message.correction?.status !== 'ready' || !message.correction.analysis) {
      return
    }

    setOpenCorrectionDetail({
      originalText: message.content,
      analysis: message.correction.analysis,
    })
  }

  return (
    <div className="flex flex-1 flex-col min-h-0">
      {messages.length > 0 && (
        <div className="px-6 pt-6">
          <span className={`${ibmPlexMono.className} text-lg font-normal text-gray-900`}>frende</span>
        </div>
      )}

      <TemporaryAiMessageList
        messages={messages}
        isResponding={isResponding}
        hasHeader={messages.length > 0}
        onOpenCorrection={openTemporaryCorrection}
      />
      <TemporaryAiMessageInput
        onSend={handleSend}
        onSendAudio={handleSendAudio}
        disabled={isResponding}
      />
      <CorrectionDetailsModal
        open={openCorrectionDetail !== null}
        onClose={() => setOpenCorrectionDetail(null)}
        analysis={openCorrectionDetail?.analysis || null}
        originalText={openCorrectionDetail?.originalText || ''}
        feedbackLanguage={feedbackLanguage}
      />
    </div>
  )
}
