import { describe, it, expect } from 'vitest'
import { encodeSseEvent } from '@/lib/ai/sse'
import { extractSseEventsFromBuffer, parseSseEventBlock } from '@/lib/ai/sseClient'

describe('sse utilities', () => {
  it('encodes SSE events with event and JSON payload', () => {
    const encoded = encodeSseEvent('delta', { text: 'hello' })
    const decoded = new TextDecoder().decode(encoded)
    expect(decoded).toBe('event: delta\ndata: {"text":"hello"}\n\n')
  })

  it('parses SSE blocks with multiple data lines', () => {
    const parsed = parseSseEventBlock('event: delta\ndata: {"text":"hel"}\ndata: {"text":"lo"}')
    expect(parsed).toEqual({
      event: 'delta',
      data: '{"text":"hel"}\n{"text":"lo"}',
    })
  })

  it('extracts full events and keeps incomplete remainder across chunks', () => {
    const chunkOne = 'event: delta\ndata: {"text":"hel"}\n\nevent: delta\ndata: {"text":"lo'
    const first = extractSseEventsFromBuffer(chunkOne)

    expect(first.events).toEqual([
      {
        event: 'delta',
        data: '{"text":"hel"}',
      },
    ])
    expect(first.remainder).toBe('event: delta\ndata: {"text":"lo')

    const second = extractSseEventsFromBuffer(
      `${first.remainder}"}\n\nevent: done\ndata: {"content":"hello"}\n\n`
    )

    expect(second.events).toEqual([
      {
        event: 'delta',
        data: '{"text":"lo"}',
      },
      {
        event: 'done',
        data: '{"content":"hello"}',
      },
    ])
    expect(second.remainder).toBe('')
  })
})
