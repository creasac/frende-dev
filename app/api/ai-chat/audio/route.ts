import { NextRequest, NextResponse } from 'next/server'
import { getLanguageName } from '@/lib/constants/languages'
import { createClient } from '@/lib/supabase/server'
import { generateGeminiContent, isGeminiConfigured } from '@/lib/ai/gemini'
import { pickContextMessages } from '@/lib/ai/context'
import { transcribeAudioWithGemini } from '@/lib/ai/stt'
import {
  MAX_AUDIO_INPUT_BYTES,
  MAX_AUDIO_REQUEST_BYTES,
  enforceApiGuards,
  enforceBlobLimit,
} from '@/lib/api/abuse-guard'
import { geminiTemporaryUnavailableResponse } from '@/lib/api/error-response'

const MAX_CANDIDATE_MESSAGES = 50

function resolveAudioExtension(mimeType: string): string {
  const safeMimeType = mimeType.toLowerCase()
  if (safeMimeType.includes('mpeg') || safeMimeType.includes('mp3')) return 'mp3'
  if (safeMimeType.includes('wav')) return 'wav'
  if (safeMimeType.includes('ogg')) return 'ogg'
  if (safeMimeType.includes('aac')) return 'aac'
  if (safeMimeType.includes('mp4')) return 'm4a'
  return 'webm'
}

function createAiAudioObjectPath(userId: string, sessionId: string, mimeType: string): string {
  const extension = resolveAudioExtension(mimeType)
  const id =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(16).slice(2)}`
  return `${userId}/${sessionId}/${Date.now()}-${id}.${extension}`
}

async function markAiAudioMessageFailed(
  supabase: Awaited<ReturnType<typeof createClient>>,
  messageId: string
) {
  await supabase
    .from('ai_chat_messages')
    .update({ transcription_status: 'failed' })
    .eq('id', messageId)
}

export async function POST(request: NextRequest) {
  let supabase: Awaited<ReturnType<typeof createClient>> | null = null
  let insertedUserMessageId: string | null = null
  let userMessageReady = false

  try {
    const guardResponse = enforceApiGuards(request, {
      routeKey: 'ai-chat-audio',
      preset: 'aiTranscribe',
      maxBodyBytes: MAX_AUDIO_REQUEST_BYTES,
    })
    if (guardResponse) {
      return guardResponse
    }

    if (!isGeminiConfigured()) {
      return NextResponse.json({ error: 'Service not configured' }, { status: 500 })
    }

    const formData = await request.formData()
    const sessionId = typeof formData.get('sessionId') === 'string'
      ? (formData.get('sessionId') as string).trim()
      : ''
    const clientAudioId = typeof formData.get('clientAudioId') === 'string'
      ? (formData.get('clientAudioId') as string).trim()
      : ''
    const file = formData.get('audio')

    if (!sessionId) {
      return NextResponse.json({ error: 'Missing sessionId' }, { status: 400 })
    }
    if (!file || !(file instanceof Blob)) {
      return NextResponse.json({ error: 'Missing audio file' }, { status: 400 })
    }

    const audioLimit = enforceBlobLimit('audio', file, MAX_AUDIO_INPUT_BYTES)
    if (audioLimit) {
      return audioLimit
    }

    supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { data: session, error: sessionError } = await supabase
      .from('ai_chat_sessions')
      .select('id, user_id, name, system_prompt, response_language, response_level')
      .eq('id', sessionId)
      .single()

    if (sessionError || !session || session.user_id !== user.id) {
      return NextResponse.json({ error: 'Session not found' }, { status: 404 })
    }

    const audioPath = createAiAudioObjectPath(user.id, sessionId, file.type || 'audio/webm')
    const { error: uploadError } = await supabase.storage
      .from('voice-messages')
      .upload(audioPath, file, {
        contentType: file.type || 'audio/webm',
        upsert: false,
      })

    if (uploadError) {
      return NextResponse.json({ error: 'Failed to store audio message' }, { status: 500 })
    }

    const { data: insertedUserMessage, error: insertUserError } = await supabase
      .from('ai_chat_messages')
      .insert({
        session_id: sessionId,
        role: 'user',
        content: '',
        audio_path: audioPath,
        transcription_status: 'processing',
        client_audio_id: clientAudioId || null,
      })
      .select('id')
      .single()

    if (insertUserError || !insertedUserMessage) {
      return NextResponse.json({ error: 'Failed to save user message' }, { status: 500 })
    }
    insertedUserMessageId = insertedUserMessage.id

    const { text: userContent } = await transcribeAudioWithGemini(file)
    const trimmedUserContent = userContent.trim()
    if (!trimmedUserContent) {
      await markAiAudioMessageFailed(supabase, insertedUserMessage.id)
      return NextResponse.json(
        {
          error: 'No speech detected in audio',
          user_message_id: insertedUserMessage.id,
          user_audio_path: audioPath,
          client_audio_id: clientAudioId || null,
        },
        { status: 400 }
      )
    }

    const { error: updateUserError } = await supabase
      .from('ai_chat_messages')
      .update({
        content: trimmedUserContent,
        transcription_status: 'ready',
      })
      .eq('id', insertedUserMessage.id)

    if (updateUserError) {
      await markAiAudioMessageFailed(supabase, insertedUserMessage.id)
      return NextResponse.json({ error: 'Failed to update transcription' }, { status: 500 })
    }
    userMessageReady = true

    const { data: messages, error: messagesError } = await supabase
      .from('ai_chat_messages')
      .select('id, role, content, created_at')
      .eq('session_id', sessionId)
      .order('created_at', { ascending: false })
      .limit(MAX_CANDIDATE_MESSAGES)

    if (messagesError || !messages) {
      return NextResponse.json({ error: 'Failed to load messages' }, { status: 500 })
    }

    const orderedMessages = messages.slice().reverse()
    const { currentMessage, contextMessages } = pickContextMessages(
      orderedMessages,
      insertedUserMessage.id
    )

    if (!currentMessage || !currentMessage.content.trim()) {
      return NextResponse.json({ error: 'No message content to process' }, { status: 400 })
    }

    const instructionLines = [
      'You are an AI assistant in a chat app.',
      'Respond only to the latest user message.',
      'Use any prior messages only if they are relevant to the latest question.',
      'Be helpful, clear, and concise unless the user asks for more detail.',
    ]

    if (session.system_prompt) {
      instructionLines.push(`System prompt: ${session.system_prompt}`)
    }

    if (session.response_language) {
      const languageName = getLanguageName(session.response_language)
      instructionLines.push(`Respond in ${languageName}.`)
    }

    if (session.response_level) {
      const levelDescriptions = {
        beginner: 'A1-A2 level: very simple vocabulary, short sentences, basic grammar.',
        intermediate: 'B1-B2 level: moderately complex vocabulary and sentence structure.',
        advanced: 'C1-C2 level: sophisticated vocabulary and nuanced, fluent expression.',
      }
      const levelKey = session.response_level as keyof typeof levelDescriptions
      instructionLines.push(`Use ${levelDescriptions[levelKey]}`)
    }

    const historyLines = contextMessages.map((msg) => `User: ${msg.content}`)
    const promptSections = [
      instructionLines.join(' '),
      historyLines.length > 0 ? `Relevant previous user messages:\n${historyLines.join('\n')}` : '',
      `User: ${currentMessage.content}`,
      'Assistant:',
    ].filter(Boolean)

    const prompt = promptSections.join('\n\n')

    const result = await generateGeminiContent({ request: prompt })
    const response = await result.response
    const responseText = response.text().trim()

    if (!responseText) {
      return NextResponse.json({ error: 'Empty response from AI' }, { status: 500 })
    }

    const { error: insertAssistantError, data: insertedAssistant } = await supabase
      .from('ai_chat_messages')
      .insert({
        session_id: sessionId,
        role: 'assistant',
        content: responseText,
      })
      .select('id')
      .single()

    if (insertAssistantError || !insertedAssistant) {
      return NextResponse.json({ error: 'Failed to save AI response' }, { status: 500 })
    }

    await supabase
      .from('ai_chat_sessions')
      .update({ updated_at: new Date().toISOString() })
      .eq('id', sessionId)

    return NextResponse.json({
      user_message_id: insertedUserMessage.id,
      user_content: trimmedUserContent,
      user_audio_path: audioPath,
      user_transcription_status: 'ready',
      client_audio_id: clientAudioId || null,
      message_id: insertedAssistant.id,
      content: responseText,
    })
  } catch (error) {
    if (supabase && insertedUserMessageId && !userMessageReady) {
      await markAiAudioMessageFailed(supabase, insertedUserMessageId)
    }
    console.error('[ai-chat audio API] Error:', error)
    const geminiFailure = geminiTemporaryUnavailableResponse(error)
    if (geminiFailure) {
      return geminiFailure
    }
    return NextResponse.json({ error: 'Failed to process audio message' }, { status: 500 })
  }
}
