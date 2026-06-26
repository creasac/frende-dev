type ParsedSseEvent = {
  event: string
  data: string
}

function parseJsonPayload(raw: string): unknown {
  try {
    return JSON.parse(raw)
  } catch {
    return raw
  }
}

async function readErrorMessage(response: Response): Promise<string> {
  const json = await response.json().catch(() => null) as { error?: string; message?: string } | null
  return json?.error || json?.message || response.statusText || 'Request failed'
}

export function parseSseEventBlock(block: string): ParsedSseEvent | null {
  const lines = block.split(/\r?\n/)
  let event = 'message'
  const dataLines: string[] = []

  for (const line of lines) {
    if (line.startsWith('event:')) {
      const parsedEvent = line.slice('event:'.length).trim()
      event = parsedEvent || 'message'
      continue
    }
    if (line.startsWith('data:')) {
      dataLines.push(line.slice('data:'.length).trimStart())
    }
  }

  if (dataLines.length === 0) {
    return null
  }

  return {
    event,
    data: dataLines.join('\n'),
  }
}

export function extractSseEventsFromBuffer(buffer: string): {
  events: ParsedSseEvent[]
  remainder: string
} {
  const events: ParsedSseEvent[] = []
  let remainder = buffer

  while (true) {
    const match = /\r?\n\r?\n/.exec(remainder)
    if (!match || match.index === undefined) {
      break
    }

    const block = remainder.slice(0, match.index)
    remainder = remainder.slice(match.index + match[0].length)

    if (!block.trim()) {
      continue
    }

    const parsed = parseSseEventBlock(block)
    if (parsed) {
      events.push(parsed)
    }
  }

  return { events, remainder }
}

export async function consumeJsonSseResponse(
  response: Response,
  onEvent: (event: string, payload: unknown) => void
): Promise<void> {
  if (!response.body) {
    throw new Error('Streaming response body is missing')
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''

  while (true) {
    const { value, done } = await reader.read()
    if (done) {
      buffer += decoder.decode()
      break
    }

    buffer += decoder.decode(value, { stream: true })
    const extracted = extractSseEventsFromBuffer(buffer)
    buffer = extracted.remainder

    for (const event of extracted.events) {
      onEvent(event.event, parseJsonPayload(event.data))
    }
  }

  const leftover = buffer.trim()
  if (leftover) {
    const parsed = parseSseEventBlock(leftover)
    if (parsed) {
      onEvent(parsed.event, parseJsonPayload(parsed.data))
    }
  }
}

export async function postJsonSse(
  url: string,
  body: unknown,
  onEvent: (event: string, payload: unknown) => void
): Promise<void> {
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
    },
    body: JSON.stringify(body),
  })

  if (!response.ok) {
    throw new Error(await readErrorMessage(response))
  }

  await consumeJsonSseResponse(response, onEvent)
}
