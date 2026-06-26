import {
  GEMINI_TEMPORARY_UNAVAILABLE_MESSAGE,
  isGeminiTemporaryUnavailableError,
} from '@/lib/ai/geminiErrors'

const encoder = new TextEncoder()

export type AiSseEventName = 'delta' | 'done' | 'error'
export type AiSsePayload = Record<string, unknown>
export type SendAiSseEvent = (event: AiSseEventName, payload: AiSsePayload) => void

export const AI_SSE_HEADERS: HeadersInit = {
  'Content-Type': 'text/event-stream; charset=utf-8',
  'Cache-Control': 'no-cache, no-transform',
  Connection: 'keep-alive',
  'X-Accel-Buffering': 'no',
}

export function encodeSseEvent(event: AiSseEventName, payload: AiSsePayload): Uint8Array {
  return encoder.encode(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`)
}

export function createAiSseResponse(
  streamHandler: (send: SendAiSseEvent) => Promise<void>
): Response {
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send: SendAiSseEvent = (event, payload) => {
        controller.enqueue(encodeSseEvent(event, payload))
      }

      try {
        await streamHandler(send)
      } catch (error) {
        console.error('[SSE] Stream handler failed:', error)
        const isGeminiUnavailable = isGeminiTemporaryUnavailableError(error)
        send('error', {
          error: isGeminiUnavailable
            ? GEMINI_TEMPORARY_UNAVAILABLE_MESSAGE
            : 'Failed to stream response',
          ...(isGeminiUnavailable ? { retryable: false } : {}),
        })
      } finally {
        controller.close()
      }
    },
  })

  return new Response(stream, { headers: AI_SSE_HEADERS })
}
