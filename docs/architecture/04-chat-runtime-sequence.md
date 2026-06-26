```mermaid
sequenceDiagram
  autonumber
  participant S as Sender UI
  participant R as Receiver UI
  participant DB as Supabase DB
  participant API as Next API Routes
  participant Storage as voice-messages
  participant Gemini as Gemini
  participant Edge as Edge TTS

  S->>DB: INSERT message row
  DB-->>R: Realtime messages INSERT/UPDATE

  alt Text message
    alt bypass_recipient_preferences = true
      R->>R: Render original text directly
    else Preference-aware text
      R->>DB: Read translation/scaling caches
      opt Missing cache entries
        R->>API: POST /api/translate and/or /api/scale
        API->>Gemini: Transform text
        API->>DB: INSERT cache rows
      end
    end
  else Voice message
    S->>Storage: Upload source audio
    S->>DB: INSERT audio message (processing or ready)
    alt bypass_recipient_preferences = true
      R->>Storage: Signed URL for source audio
      R->>R: Play original audio
    else Finalized voice pipeline
      S->>API: POST /api/voice-message/finalize
      API->>Storage: Download source audio
      API->>Gemini: Transcribe once
      API->>DB: Load participant preferences
      loop each recipient
        opt Needs translation/scaling
          API->>Gemini: Transform transcript text
        end
        API->>Edge: Synthesize recipient audio
        API->>Storage: Upload final MP3
        API->>DB: UPSERT message_voice_renderings
      end
      API->>DB: UPDATE messages.processing_status = ready
      DB-->>R: Realtime rendering updates
    end
  end

  opt Sender auto-correction enabled and non-bypass
    S->>API: POST /api/correction
    API->>Gemini: Correction analysis
    API->>DB: UPSERT message_corrections
  end
```
