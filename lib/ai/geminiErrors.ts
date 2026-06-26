export const GEMINI_TEMPORARY_UNAVAILABLE_CODE = 'GEMINI_TEMPORARY_UNAVAILABLE'
export const GEMINI_TEMPORARY_UNAVAILABLE_MESSAGE =
  'Frende AI is temporarily unavailable. Please try again later.'

type GeminiError = Error & {
  code?: string
  status?: number
  retryable?: boolean
  cause?: unknown
}

export function createGeminiTemporaryUnavailableError(cause?: unknown): GeminiError {
  const error = new Error(GEMINI_TEMPORARY_UNAVAILABLE_MESSAGE) as GeminiError
  error.name = 'GeminiTemporaryUnavailableError'
  error.code = GEMINI_TEMPORARY_UNAVAILABLE_CODE
  error.status = 503
  error.retryable = false
  if (cause !== undefined) {
    error.cause = cause
  }
  return error
}

export function isGeminiTemporaryUnavailableError(error: unknown): boolean {
  if (!error || typeof error !== 'object') {
    return false
  }

  const candidate = error as GeminiError
  return (
    candidate.code === GEMINI_TEMPORARY_UNAVAILABLE_CODE ||
    candidate.name === 'GeminiTemporaryUnavailableError'
  )
}
