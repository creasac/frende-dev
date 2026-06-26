```mermaid
erDiagram
  PROFILES ||--|| PUBLIC_PROFILES : projects
  PROFILES ||--o{ CONVERSATION_PARTICIPANTS : joins
  CONVERSATIONS ||--o{ CONVERSATION_PARTICIPANTS : has
  CONVERSATIONS ||--o{ MESSAGES : contains
  PROFILES ||--o{ MESSAGES : sends_as_sender
  MESSAGES ||--o{ MESSAGE_TRANSLATIONS : translation_cache
  MESSAGES ||--o{ MESSAGE_SCALED_TEXTS : scaling_cache
  MESSAGES ||--o{ MESSAGE_VOICE_RENDERINGS : voice_rendering
  PROFILES ||--o{ MESSAGE_VOICE_RENDERINGS : rendering_owner
  MESSAGES ||--o{ MESSAGE_CORRECTIONS : correction
  PROFILES ||--o{ MESSAGE_CORRECTIONS : owns

  PROFILES ||--o{ AI_CHAT_SESSIONS : owns
  AI_CHAT_SESSIONS ||--o{ AI_CHAT_MESSAGES : contains
  AI_CHAT_MESSAGES ||--o{ AI_CHAT_MESSAGE_CORRECTIONS : correction
  PROFILES ||--o{ AI_CHAT_MESSAGE_CORRECTIONS : owns

  PROFILES {
    uuid id PK
    text username
    text display_name
    text language_preference
    text feedback_language
    text language_proficiency
    bool auto_correction_enabled
    text tts_voice
    smallint tts_rate
  }

  PUBLIC_PROFILES {
    uuid id PK
    text username
    text display_name
    text bio
    text avatar_url
  }

  CONVERSATIONS {
    uuid id PK
    bool is_group
    text group_name
    timestamptz updated_at
  }

  CONVERSATION_PARTICIPANTS {
    uuid id PK
    uuid conversation_id FK
    uuid user_id FK
    bool is_admin
    timestamptz joined_at
    timestamptz cleared_at
    timestamptz hidden_at
  }

  MESSAGES {
    uuid id PK
    uuid conversation_id FK
    uuid sender_id FK
    text content_type
    text original_text
    text original_language
    text audio_path
    text processing_status
    bool bypass_recipient_preferences
    timestamptz created_at
  }

  MESSAGE_TRANSLATIONS {
    uuid id PK
    uuid message_id FK
    text target_language
    text translated_text
  }

  MESSAGE_SCALED_TEXTS {
    uuid id PK
    uuid message_id FK
    text target_language
    text target_proficiency
    text scaled_text
  }

  MESSAGE_VOICE_RENDERINGS {
    uuid id PK
    uuid message_id FK
    uuid user_id FK
    text final_text
    text transcript_text
    text final_audio_path
    text processing_status
    text error_message
  }

  MESSAGE_CORRECTIONS {
    uuid id PK
    uuid message_id FK
    uuid user_id FK
    text feedback_language
    text corrected_sentence
    int overall_score
    jsonb issues
    jsonb word_suggestions
    bool has_issues
  }

  AI_CHAT_SESSIONS {
    uuid id PK
    uuid user_id FK
    text name
    text response_language
    text response_level
    text system_prompt
    timestamptz updated_at
  }

  AI_CHAT_MESSAGES {
    uuid id PK
    uuid session_id FK
    text role
    text content
    text audio_path
    text transcription_status
    timestamptz created_at
  }

  AI_CHAT_MESSAGE_CORRECTIONS {
    uuid id PK
    uuid ai_message_id FK
    uuid user_id FK
    text feedback_language
    text corrected_sentence
    int overall_score
    jsonb issues
    jsonb word_suggestions
    bool has_issues
  }
```
