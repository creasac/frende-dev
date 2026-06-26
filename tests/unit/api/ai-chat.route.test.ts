import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  isGeminiConfigured: vi.fn(),
  generateGeminiContent: vi.fn(),
  generateGeminiContentStream: vi.fn(),
  getUser: vi.fn(),
  from: vi.fn(),
}))

vi.mock('@/lib/supabase/server', () => ({
  createClient: mocks.createClient,
}))

vi.mock('@/lib/ai/gemini', () => ({
  isGeminiConfigured: mocks.isGeminiConfigured,
  generateGeminiContent: mocks.generateGeminiContent,
  generateGeminiContentStream: mocks.generateGeminiContentStream,
}))

async function jsonRequest(body: unknown) {
  return new NextRequest('http://localhost/api/ai-chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

describe('POST /api/ai-chat', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.isGeminiConfigured.mockReturnValue(true)
    mocks.getUser.mockResolvedValue({
      data: {
        user: { id: 'user-1' },
      },
    })
    mocks.generateGeminiContent.mockResolvedValue({
      response: Promise.resolve({ text: () => 'Hello world' }),
    })
    mocks.generateGeminiContentStream.mockResolvedValue({
      stream: (async function* () {
        yield { text: () => 'Hello ' }
        yield { text: () => 'world' }
      })(),
      response: Promise.resolve({ text: () => 'Hello world' }),
    })
  })

  it('returns 400 when missing sessionId', async () => {
    const { POST } = await import('@/app/api/ai-chat/route')
    const req = await jsonRequest({})
    const res = await POST(req)
    expect(res.status).toBe(400)
  })

  it('streams response and persists assistant message once', async () => {
    const sessionSelectSingle = vi.fn().mockResolvedValue({
      data: {
        id: 'session-1',
        user_id: 'user-1',
        name: 'AI Chat',
        system_prompt: null,
        response_language: null,
        response_level: null,
      },
      error: null,
    })
    const sessionSelectEq = vi.fn(() => ({
      single: sessionSelectSingle,
    }))
    const sessionSelect = vi.fn(() => ({
      eq: sessionSelectEq,
    }))
    const sessionUpdateEq = vi.fn().mockResolvedValue({ error: null })
    const sessionUpdate = vi.fn(() => ({
      eq: sessionUpdateEq,
    }))

    const messagesSelectLimit = vi.fn().mockResolvedValue({
      data: [
        { id: 'm1', role: 'user', content: 'Hi', created_at: '2026-02-16T00:00:00.000Z' },
        { id: 'm2', role: 'assistant', content: 'Hello!', created_at: '2026-02-16T00:00:01.000Z' },
        { id: 'm3', role: 'user', content: 'How are you?', created_at: '2026-02-16T00:00:02.000Z' },
      ],
      error: null,
    })
    const messagesSelectOrder = vi.fn(() => ({
      limit: messagesSelectLimit,
    }))
    const messagesSelectEq = vi.fn(() => ({
      order: messagesSelectOrder,
    }))
    const messagesSelect = vi.fn(() => ({
      eq: messagesSelectEq,
    }))
    const messagesInsertSingle = vi.fn().mockResolvedValue({
      data: { id: 'assistant-1' },
      error: null,
    })
    const messagesInsertSelect = vi.fn(() => ({
      single: messagesInsertSingle,
    }))
    const messagesInsert = vi.fn(() => ({
      select: messagesInsertSelect,
    }))

    mocks.from.mockImplementation((table: string) => {
      if (table === 'ai_chat_sessions') {
        return {
          select: sessionSelect,
          update: sessionUpdate,
        }
      }
      if (table === 'ai_chat_messages') {
        return {
          select: messagesSelect,
          insert: messagesInsert,
        }
      }
      throw new Error(`Unexpected table: ${table}`)
    })

    mocks.createClient.mockResolvedValue({
      auth: {
        getUser: mocks.getUser,
      },
      from: mocks.from,
    })

    const { POST } = await import('@/app/api/ai-chat/route')
    const req = await jsonRequest({
      sessionId: 'session-1',
      messageId: 'm3',
      stream: true,
    })
    const res = await POST(req)

    expect(res.headers.get('Content-Type')).toContain('text/event-stream')
    const body = await res.text()
    expect(body).toContain('event: delta')
    expect(body).toContain('"text":"Hello "')
    expect(body).toContain('event: done')
    expect(body).toContain('"message_id":"assistant-1"')
    expect(body).toContain('"content":"Hello world"')
    expect(messagesInsert).toHaveBeenCalledTimes(1)
    expect(messagesInsert).toHaveBeenCalledWith(
      expect.objectContaining({
        session_id: 'session-1',
        role: 'assistant',
        content: 'Hello world',
      })
    )
    expect(sessionUpdate).toHaveBeenCalledTimes(1)
  })
})
