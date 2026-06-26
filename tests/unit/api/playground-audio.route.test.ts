import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import { resetApiRateLimitStoreForTests } from '@/lib/api/abuse-guard'

const geminiMocks = vi.hoisted(() => ({
  isGeminiConfigured: vi.fn(),
  generateGeminiContent: vi.fn(),
}))

vi.mock('@/lib/ai/gemini', () => geminiMocks)

function formRequest(formData: FormData) {
  return new NextRequest('http://localhost/api/playground/audio', {
    method: 'POST',
    body: formData,
  })
}

describe('POST /api/playground/audio', () => {
  beforeEach(() => {
    resetApiRateLimitStoreForTests()
    geminiMocks.isGeminiConfigured.mockReturnValue(true)
    geminiMocks.generateGeminiContent.mockResolvedValue({
      response: { text: () => '{"text":"hello world"}' },
    })
  })

  it('returns 400 when feature is missing', async () => {
    const { POST } = await import('@/app/api/playground/audio/route')
    const formData = new FormData()
    formData.append('audio', new Blob(['voice'], { type: 'audio/webm' }), 'voice.webm')

    const res = await POST(formRequest(formData))
    expect(res.status).toBe(400)
  })

  it('returns 400 when audio is missing', async () => {
    const { POST } = await import('@/app/api/playground/audio/route')
    const formData = new FormData()
    formData.append('feature', 'translate')
    formData.append('targetLanguage', 'en')

    const res = await POST(formRequest(formData))
    expect(res.status).toBe(400)
  })

  it('returns 500 when service is not configured', async () => {
    geminiMocks.isGeminiConfigured.mockReturnValue(false)
    const { POST } = await import('@/app/api/playground/audio/route')
    const formData = new FormData()
    formData.append('feature', 'tts')
    formData.append('audio', new Blob(['voice'], { type: 'audio/webm' }), 'voice.webm')

    const res = await POST(formRequest(formData))
    expect(res.status).toBe(500)
  })

  it('returns translate payload from audio', async () => {
    geminiMocks.generateGeminiContent.mockResolvedValue({
      response: {
        text: () =>
          '{"original":"hola","translations":{"direct":"hello","formal":"greetings","casual":"hey"}}',
      },
    })

    const { POST } = await import('@/app/api/playground/audio/route')
    const formData = new FormData()
    formData.append('feature', 'translate')
    formData.append('targetLanguage', 'en')
    formData.append('audio', new Blob(['voice'], { type: 'audio/webm' }), 'voice.webm')

    const res = await POST(formRequest(formData))
    const json = await res.json()

    expect(res.status).toBe(200)
    expect(json.original).toBe('hola')
    expect(json.translations.direct).toBe('hello')
    expect(json.translations.formal).toBe('greetings')
    expect(json.translations.casual).toBe('hey')
  })
})
