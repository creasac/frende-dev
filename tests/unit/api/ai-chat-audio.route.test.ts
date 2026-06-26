import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import { resetApiRateLimitStoreForTests } from '@/lib/api/abuse-guard'

const geminiMocks = vi.hoisted(() => ({
  isGeminiConfigured: vi.fn(),
}))

vi.mock('@/lib/ai/gemini', () => ({
  isGeminiConfigured: geminiMocks.isGeminiConfigured,
  generateGeminiContent: vi.fn(),
}))

function formRequest(formData: FormData) {
  return new NextRequest('http://localhost/api/ai-chat/audio', {
    method: 'POST',
    body: formData,
  })
}

describe('POST /api/ai-chat/audio', () => {
  beforeEach(() => {
    resetApiRateLimitStoreForTests()
    geminiMocks.isGeminiConfigured.mockReturnValue(true)
  })

  it('returns 400 when sessionId is missing', async () => {
    const { POST } = await import('@/app/api/ai-chat/audio/route')
    const formData = new FormData()
    formData.append('audio', new Blob(['voice'], { type: 'audio/webm' }), 'voice.webm')

    const res = await POST(formRequest(formData))
    expect(res.status).toBe(400)
  })

  it('returns 400 when audio file is missing', async () => {
    const { POST } = await import('@/app/api/ai-chat/audio/route')
    const formData = new FormData()
    formData.append('sessionId', 'session-1')

    const res = await POST(formRequest(formData))
    expect(res.status).toBe(400)
  })
})
