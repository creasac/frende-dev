'use client'

import { useLayoutEffect, useRef, useState } from 'react'
import { IBM_Plex_Mono } from 'next/font/google'
import MarkdownMessage from './MarkdownMessage'
import CorrectionSummary from '@/components/correction/CorrectionSummary'
import VoiceMessagePlayer from '@/components/chat/VoiceMessagePlayer'
import { type CorrectionAnalysis } from '@/types/correction'

const ibmPlexMono = IBM_Plex_Mono({
  subsets: ['latin'],
  weight: ['400'],
})

export type TemporaryAiMessage = {
  id: string
  role: 'user' | 'assistant'
  content: string
  created_at: string
  audio_url?: string
  transcription_status?: 'processing' | 'ready' | 'failed'
  streaming_status?: 'streaming' | 'error'
  correction?: {
    status: 'pending' | 'ready' | 'failed'
    analysis?: CorrectionAnalysis
  }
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

export default function TemporaryAiMessageList({
  messages,
  isResponding,
  hasHeader = false,
  onOpenCorrection,
}: {
  messages: TemporaryAiMessage[]
  isResponding: boolean
  hasHeader?: boolean
  onOpenCorrection?: (messageId: string) => void
}) {
  const [voiceTranscriptVisibility, setVoiceTranscriptVisibility] = useState<Record<string, boolean>>(
    {}
  )
  const hasStreamingAssistant = messages.some(
    (message) => message.role === 'assistant' && message.streaming_status === 'streaming'
  )
  const scrollContainerRef = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const container = scrollContainerRef.current
    if (!container) return
    container.scrollTo({ top: container.scrollHeight, behavior: 'auto' })
  }, [messages, isResponding])

  return (
    <div
      ref={scrollContainerRef}
      className={`flex-1 min-h-0 overflow-y-auto overscroll-contain px-6 pb-4 space-y-4 scrollbar-slim ${
        hasHeader ? 'pt-4' : 'pt-6'
      }`}
      data-testid="temp-ai-list"
    >
      {messages.length === 0 ? (
        <div className="flex h-full items-center justify-center" data-testid="temp-ai-empty">
          <div className="text-center">
            <h1 className={`${ibmPlexMono.className} text-4xl sm:text-5xl font-normal text-gray-900`}>frende</h1>
            <p className="mt-2 text-[20px] text-gray-500">talk with anyone, anywhere</p>
          </div>
        </div>
      ) : (
        <>
          {messages.map((message) => {
            const isUser = message.role === 'user'
            const isVoiceMessage = Boolean(message.audio_url)
            const transcriptionStatus = message.transcription_status || 'ready'
            const canToggleTranscript =
              isVoiceMessage &&
              transcriptionStatus === 'ready' &&
              message.content.trim().length > 0
            const isTranscriptVisible = voiceTranscriptVisibility[message.id] ?? false
            const isStreamingAssistant =
              message.role === 'assistant' && message.streaming_status === 'streaming'
            const isStreamErrorAssistant =
              message.role === 'assistant' && message.streaming_status === 'error'

            return (
              <div
                key={message.id}
                className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}
                data-testid="temp-ai-message"
              >
                <div className={`flex max-w-[80%] flex-col ${isUser ? 'items-end' : 'items-start'}`}>
                  <div
                    className={`w-fit max-w-[100%] rounded-2xl px-4 py-2 ${
                      isUser ? 'bg-azure text-white' : 'bg-gray-200 text-gray-900'
                    }`}
                  >
                    {isVoiceMessage ? (
                      <>
                        <VoiceMessagePlayer
                          src={message.audio_url as string}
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
                          message.content.trim().length > 0 ? (
                            <MarkdownMessage content={message.content} className="text-sm" />
                          ) : isStreamingAssistant ? (
                            <p className="text-sm italic text-gray-600">Thinking...</p>
                          ) : null
                        )}
                        {isStreamErrorAssistant && (
                          <p className="mt-2 text-xs text-red-600">Response interrupted.</p>
                        )}
                        <div className="mt-1 text-xs opacity-75 text-right">
                          {formatMessageTime(message.created_at)}
                        </div>
                      </>
                    )}
                  </div>

                  {isUser && message.correction?.status === 'ready' && message.correction.analysis && (
                    <CorrectionSummary
                      analysis={message.correction.analysis}
                      originalText={message.content}
                      align="right"
                      onOpenDetails={
                        onOpenCorrection
                          ? () => onOpenCorrection(message.id)
                          : undefined
                      }
                    />
                  )}
                </div>
              </div>
            )
          })}
        </>
      )}

      {isResponding && !hasStreamingAssistant && (
        <div className="flex justify-start">
          <div className="max-w-[80%] rounded-2xl px-4 py-2 bg-gray-200 text-gray-900">
            <p className="text-sm italic text-gray-600">Thinking...</p>
          </div>
        </div>
      )}

      <div className="h-4" />
    </div>
  )
}
