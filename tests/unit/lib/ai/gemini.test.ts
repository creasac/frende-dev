import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const { constructedKeys, generateContentMock, generateContentStreamMock } = vi.hoisted(() => ({
  constructedKeys: [] as string[],
  generateContentMock: vi.fn(),
  generateContentStreamMock: vi.fn(),
}))

vi.mock('@google/generative-ai', () => {
  class GoogleGenerativeAI {
    constructor(key: string) {
      constructedKeys.push(key)
    }
    getGenerativeModel() {
      return {
        generateContent: generateContentMock,
        generateContentStream: generateContentStreamMock,
      }
    }
  }
  return { GoogleGenerativeAI }
})

async function loadModule() {
  vi.resetModules()
  return await import('@/lib/ai/gemini')
}

describe('gemini client', () => {
  beforeEach(() => {
    constructedKeys.length = 0
    generateContentMock.mockReset()
    generateContentStreamMock.mockReset()
    delete process.env.GEMINI_API_KEY
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('detects a configured key', async () => {
    process.env.GEMINI_API_KEY = 'key-1'
    const { isGeminiConfigured } = await loadModule()
    expect(isGeminiConfigured()).toBe(true)
  })

  it('uses the configured key for content generation', async () => {
    process.env.GEMINI_API_KEY = 'key-1'

    generateContentMock.mockResolvedValue({
      response: { text: () => 'ok' },
    })

    const { generateGeminiContent } = await loadModule()
    const result = await generateGeminiContent({ request: 'hello' })
    const text = await result.response.text()

    expect(text).toBe('ok')
    expect(constructedKeys).toEqual(['key-1'])
    expect(generateContentMock).toHaveBeenCalledTimes(1)
  })

  it('streams content responses', async () => {
    process.env.GEMINI_API_KEY = 'key-1'

    generateContentStreamMock.mockResolvedValue({
      stream: (async function* () {
        yield { text: () => 'hel' }
        yield { text: () => 'lo' }
      })(),
      response: Promise.resolve({ text: () => 'hello' }),
    })

    const { generateGeminiContentStream } = await loadModule()
    const result = await generateGeminiContentStream({ request: 'hello' })

    let aggregated = ''
    for await (const chunk of result.stream) {
      aggregated += chunk.text()
    }

    expect(aggregated).toBe('hello')
    expect(constructedKeys).toEqual(['key-1'])
    expect(generateContentStreamMock).toHaveBeenCalledTimes(1)
  })

  it('throws when no key is configured', async () => {
    const { generateGeminiContent } = await loadModule()
    await expect(generateGeminiContent({ request: 'hello' })).rejects.toThrow(
      'Gemini API key is not configured'
    )
  })
})
