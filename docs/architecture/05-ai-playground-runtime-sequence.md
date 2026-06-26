```mermaid
sequenceDiagram
  autonumber
  participant C as Client UI
  participant Q as Retry Queues
  participant DB as Supabase DB
  participant API as Next API Routes
  participant Storage as voice-messages
  participant Gemini as Gemini
  participant Edge as Edge TTS

  alt Temporary AI (home `/`)
    alt text input
      C->>API: POST /api/ai-chat/temporary (stream=true)
      API->>Gemini: Stream assistant reply
      loop token stream
        API-->>C: SSE delta events
      end
      API-->>C: SSE done (final content)
    else audio input
      C->>API: POST /api/ai-chat/temporary/audio
      API->>Gemini: Transcribe audio
      API->>Gemini: Generate assistant reply
      API-->>C: userContent + assistant content
    end
    Note over C,API: If stream fails before first token, client retries non-stream JSON path
    C->>C: Keep thread local (not persisted)
  else Saved AI (`/chat/ai/[sessionId]`)
    alt text input
      C->>DB: INSERT ai_chat_messages (role=user)
      C->>API: POST /api/ai-chat (stream=true)
    else audio input
      C->>API: POST /api/ai-chat/audio
      API->>Storage: Upload source audio
      API->>DB: INSERT user row (transcription=processing)
      API->>Gemini: Transcribe audio
      API->>DB: UPDATE user row (transcription=ready)
    end
    API->>DB: Verify session ownership + load context
    API->>Gemini: Stream assistant reply
    loop token stream
      API-->>C: SSE delta events
    end
    API->>DB: INSERT assistant row + bump session updated_at
    API-->>C: SSE done (message_id + content)
    Note over C,API: If saved-AI stream fails before first token, client retries queued JSON path
  end

  rect rgb(245, 247, 250)
    Note over C,Edge: Playground tool execution (`/play/*`)
    alt text-driven tools
      C->>Q: postJsonWithRetry(...)
      Q->>API: /api/translate-with-alternatives | /alternatives | /correction | /scale
      API->>Gemini: Tool-specific prompt
      API-->>C: Structured JSON result
    else audio-driven tools
      alt Speech to Text
        C->>Q: transcribeAudioWithRetry(...)
        Q->>API: POST /api/transcribe
        API->>Gemini: Transcription
      else Translate/Alternatives/Correction/Scale from audio
        C->>API: POST /api/playground/audio
        API->>Gemini: Audio tool prompt
      end
      API-->>C: Structured JSON result
    end
    opt TTS playback
      C->>API: POST /api/tts
      API->>Edge: Synthesize MP3
      API-->>C: Audio stream
    end
  end
```
