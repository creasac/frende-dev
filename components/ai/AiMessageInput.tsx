'use client'

import { useState, useRef, useEffect } from 'react'
import { createClient } from '@/lib/supabase/client'
import { postJsonWithRetry } from '@/lib/ai/apiRequestQueue'
import { postJsonSse } from '@/lib/ai/sseClient'

export type PendingAiAudioMessage = {
  clientAudioId: string
  audioUrl: string
  createdAt: string
}

function getPayloadString(payload: unknown, key: string): string {
  if (!payload || typeof payload !== 'object') {
    return ''
  }

  const candidate = payload as Record<string, unknown>
  const value = candidate[key]
  return typeof value === 'string' ? value : ''
}

export default function AiMessageInput({
  sessionId,
  onRespondingChange,
  onMessagesUpdated,
  onAudioPending,
  onAudioPendingResolved,
  onAssistantStreamStart,
  onAssistantStreamDelta,
  onAssistantStreamDone,
  onAssistantStreamError,
  disabled,
}: {
  sessionId: string
  onRespondingChange: (value: boolean) => void
  onMessagesUpdated?: () => void
  onAudioPending?: (pending: PendingAiAudioMessage) => void
  onAudioPendingResolved?: (clientAudioId: string) => void
  onAssistantStreamStart?: () => void
  onAssistantStreamDelta?: (delta: string) => void
  onAssistantStreamDone?: () => void
  onAssistantStreamError?: (message: string) => void
  disabled?: boolean
}) {
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [isInputFocused, setIsInputFocused] = useState(false)
  const [error, setError] = useState('')
  const [isRecording, setIsRecording] = useState(false)
  const [recordingTime, setRecordingTime] = useState(0)
  const inputRef = useRef<HTMLTextAreaElement | null>(null)
  const mediaRecorderRef = useRef<MediaRecorder | null>(null)
  const audioChunksRef = useRef<Blob[]>([])
  const timerRef = useRef<NodeJS.Timeout | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const supabase = createClient()
  const maxInputHeight = 120

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current)
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop())
      }
    }
  }, [])

  useEffect(() => {
    const id = requestAnimationFrame(() => {
      if (!disabled && !isRecording) {
        inputRef.current?.focus()
      }
    })
    return () => cancelAnimationFrame(id)
  }, [sessionId, disabled, isRecording])

  useEffect(() => {
    const el = inputRef.current
    if (!el) return
    el.style.height = 'auto'
    const nextHeight = Math.min(el.scrollHeight, maxInputHeight)
    el.style.height = `${nextHeight}px`
    el.style.overflowY = el.scrollHeight > maxInputHeight ? 'auto' : 'hidden'
  }, [text, maxInputHeight])

  async function requestAiResponse(messageId: string) {
    let hasDelta = false
    let doneReceived = false

    onAssistantStreamStart?.()

    try {
      await postJsonSse(
        '/api/ai-chat',
        { sessionId, messageId, stream: true },
        (event, payload) => {
          if (event === 'delta') {
            const delta = getPayloadString(payload, 'text')
            if (!delta) {
              return
            }
            hasDelta = true
            onAssistantStreamDelta?.(delta)
            return
          }

          if (event === 'done') {
            doneReceived = true
            onAssistantStreamDone?.()
            return
          }

          if (event === 'error') {
            const message = getPayloadString(payload, 'error')
            throw new Error(message || 'Failed to generate response')
          }
        }
      )

      if (!doneReceived) {
        throw new Error('Incomplete response from AI')
      }

      onMessagesUpdated?.()
    } catch (err) {
      if (!hasDelta) {
        try {
          await postJsonWithRetry(
            '/api/ai-chat',
            { sessionId, messageId },
            { source: 'AiMessageInput', persist: true }
          )
          onAssistantStreamDone?.()
          onMessagesUpdated?.()
          return
        } catch (fallbackError) {
          console.error('[AiMessageInput] Fallback request error:', fallbackError)
          const message =
            fallbackError instanceof Error ? fallbackError.message : 'Failed to send message'
          onAssistantStreamError?.(message)
          return
        }
      }

      console.error('[AiMessageInput] Stream error:', err)
      const message = err instanceof Error ? err.message : 'Failed to send message'
      onAssistantStreamError?.(message)
    } finally {
      onRespondingChange(false)
    }
  }

  async function sendMessageContent(content: string): Promise<boolean> {
    const trimmed = content.trim()
    if (!trimmed || sending || disabled) return false

    setSending(true)
    setError('')
    onRespondingChange(true)

    try {
      const { data, error: insertError } = await supabase
        .from('ai_chat_messages')
        .insert({
          session_id: sessionId,
          role: 'user',
          content: trimmed,
        })
        .select('id')
        .single()

      if (insertError || !data) {
        throw insertError || new Error('Failed to send message')
      }

      onMessagesUpdated?.()

      await supabase
        .from('ai_chat_sessions')
        .update({ updated_at: new Date().toISOString() })
        .eq('id', sessionId)

      setSending(false)
      void requestAiResponse(data.id)
      return true
    } catch (err) {
      console.error('[AiMessageInput] Error:', err)
      setError(err instanceof Error ? err.message : 'Failed to send message')
      onRespondingChange(false)
      setSending(false)
      return false
    }
  }

  async function sendAudioMessage(blob: Blob, clientAudioId: string): Promise<boolean> {
    if (blob.size === 0 || sending || disabled) {
      return false
    }

    setSending(true)
    setError('')
    onRespondingChange(true)

    try {
      const formData = new FormData()
      formData.append('sessionId', sessionId)
      formData.append('clientAudioId', clientAudioId)
      formData.append('audio', blob, 'voice.webm')

      const response = await fetch('/api/ai-chat/audio', {
        method: 'POST',
        body: formData,
      })

      if (!response.ok) {
        const errorData = (await response.json().catch(() => null)) as { error?: string } | null
        throw new Error(errorData?.error || 'Failed to send audio message')
      }

      onMessagesUpdated?.()
      return true
    } catch (err) {
      console.error('[AiMessageInput] Audio send error:', err)
      setError(err instanceof Error ? err.message : 'Failed to send audio message')
      return false
    } finally {
      onAudioPendingResolved?.(clientAudioId)
      onRespondingChange(false)
      setSending(false)
    }
  }

  async function handleSend() {
    const wasSent = await sendMessageContent(text)
    if (wasSent) {
      setText('')
    }
  }

  async function startRecording() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      streamRef.current = stream
      const mediaRecorder = new MediaRecorder(stream, {
        mimeType: 'audio/webm;codecs=opus',
      })

      mediaRecorderRef.current = mediaRecorder
      audioChunksRef.current = []

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data)
        }
      }

      mediaRecorder.onstop = async () => {
        const blob = new Blob(audioChunksRef.current, { type: 'audio/webm' })
        stream.getTracks().forEach((track) => track.stop())
        streamRef.current = null

        if (blob.size === 0) {
          setError('Recorded audio is empty. Please try again.')
          setRecordingTime(0)
          audioChunksRef.current = []
          return
        }

        const clientAudioId =
          typeof crypto !== 'undefined' && 'randomUUID' in crypto
            ? crypto.randomUUID()
            : `${Date.now()}-${Math.random().toString(16).slice(2)}`
        const audioUrl = URL.createObjectURL(blob)
        onAudioPending?.({
          clientAudioId,
          audioUrl,
          createdAt: new Date().toISOString(),
        })

        try {
          await sendAudioMessage(blob, clientAudioId)
        } finally {
          if (!onAudioPending) {
            URL.revokeObjectURL(audioUrl)
          }
          setRecordingTime(0)
          audioChunksRef.current = []
        }
      }

      mediaRecorder.start()
      setIsRecording(true)
      setRecordingTime(0)

      timerRef.current = setInterval(() => {
        setRecordingTime((prev) => prev + 1)
      }, 1000)
    } catch (error) {
      console.error('Failed to start recording:', error)
      alert('Failed to access microphone. Please check permissions.')
    }
  }

  function stopRecording() {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop()
      setIsRecording(false)
      if (timerRef.current) {
        clearInterval(timerRef.current)
        timerRef.current = null
      }
    }
  }

  function formatTime(seconds: number): string {
    const mins = Math.floor(seconds / 60)
    const secs = Math.floor(seconds % 60)
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`
  }

  return (
    <div className="px-4 pt-2 pb-4">
      {error && <p className="mb-2 text-sm text-red-600">{error}</p>}

      {isRecording && (
        <div className="mb-2 flex items-center justify-between rounded-lg bg-red-50 p-2">
          <div className="flex items-center gap-2">
            <div className="h-3 w-3 animate-pulse rounded-full bg-red-500"></div>
            <span className="text-sm font-medium text-red-600">
              Recording... {formatTime(recordingTime)}
            </span>
          </div>
          <button
            onClick={stopRecording}
            className="rounded bg-red-600 px-3 py-1 text-sm text-white hover:bg-red-700"
          >
            Stop
          </button>
        </div>
      )}

      <form onSubmit={(event) => { event.preventDefault(); handleSend() }} className="flex items-center justify-center gap-2">
        <button
          type="button"
          onClick={isRecording ? stopRecording : startRecording}
          disabled={disabled || sending}
          className={`flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full ${isRecording
            ? 'bg-red-600 text-white hover:bg-red-700'
            : 'bg-gray-200 text-gray-700 hover:bg-azure-hover-lift hover:text-white no-hover-dim'
            } disabled:bg-gray-400`}
          title={isRecording ? 'Stop recording' : 'Record voice message'}
        >
          {isRecording ? (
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
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault()
              handleSend()
            }
          }}
          placeholder={disabled ? 'Waiting for AI response...' : 'hello frende...'}
          disabled={disabled || sending || isRecording}
          rows={1}
          ref={inputRef}
          autoFocus
          onFocus={() => setIsInputFocused(true)}
          onBlur={() => setIsInputFocused(false)}
          className="flex-1 max-w-2xl min-h-12 max-h-[120px] resize-none rounded-full border-2 px-5 py-3 leading-5 focus:outline-none focus:ring-2 focus:ring-azure"
          style={{ borderColor: isInputFocused ? 'var(--azure-blue)' : 'var(--color-gray-400)' }}
        />
        <button
          type="submit"
          disabled={disabled || sending || !text.trim() || isRecording}
          className="no-hover-dim flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full bg-azure text-white bg-azure-hover-lift disabled:bg-gray-400"
        >
          {sending ? (
            <div className="h-5 w-5 animate-spin rounded-full border-2 border-white border-t-transparent" />
          ) : (
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 4.5L21 12m0 0l-7.5 7.5M21 12H3" />
            </svg>
          )}
        </button>
      </form>
    </div>
  )
}
