# Chat Workflows

## Mode Matrix

| Surface | Message Type | Locked Mode | Processing | Receiver Personalization | Sender Auto-Correction |
|---|---|---|---|---|---|
| Temporary AI (`/`) | Text | N/A | Client requests `/api/ai-chat/temporary` with SSE streaming (`stream=true`); pre-delta failures fall back to JSON request | N/A | Optional, local-only analysis |
| Temporary AI (`/`) | Audio | N/A | Client sends raw audio to `/api/ai-chat/temporary/audio`; client shows immediate local voice playback; server transcribes + responds | N/A | Optional, local-only analysis on transcribed user text |
| Permanent AI (`/ai`) | Text | N/A | Client inserts user row, then requests `/api/ai-chat` with SSE streaming (`stream=true`); assistant row persists once stream completes; pre-delta failures fall back to queued JSON request | N/A | Optional, persisted in `ai_chat_message_corrections` |
| Permanent AI (`/ai`) | Audio | N/A | Client sends raw audio to `/api/ai-chat/audio`; server persists `audio_path` + processing row, then transcribes/updates + responds | N/A | Optional, persisted in `ai_chat_message_corrections` |
| Personal/Group Chat | Text | `true` | None | None | None |
| Personal/Group Chat | Audio | `true` | None | None | None |
| Personal/Group Chat | Text | `false` | Translate/scale as needed | Yes (language/proficiency) | Optional, persisted in `message_corrections` |
| Personal/Group Chat | Audio | `false` | Transcribe, then translate/scale as needed, then synthesize TTS | Yes (language/proficiency + TTS voice/rate) | Optional, persisted in `message_corrections` |

`Locked mode` corresponds to `messages.bypass_recipient_preferences = true`.

## Locked Mode Contract

- No translation, no scaling, no correction generation.
- Message is immediately available (`messages.processing_status='ready'`).
- For locked audio, receiver playback uses original uploaded audio (`messages.audio_path`).

## Auto-Correction Contract

- Applies to sender-authored messages only when auto-correction is enabled.
- Trigger scope is realtime/new messages in the active session; no historical backfill generation on chat load.
- Persisted AI chat correction is generated from realtime user-message inserts, with a same-session load/reconnect fallback for newly created user messages to avoid missed inserts.
- Chat/AI correction keeps the corrected sentence in the detected input language (no forced source language hint).
- Correction output includes corrected sentence, score, issues, suggestions, praise, and tip.
- Capitalization is evaluated as normal writing quality.
- Explanation/details open in an in-place modal (not navigation to Playground).

## Saved AI Session Actions

- `Clear chat history` in saved AI chat deletes all rows in `ai_chat_messages` for that session and keeps the session settings.
- `Delete chat` in saved AI chat deletes the `ai_chat_sessions` row, which cascades and removes all session messages and AI message corrections.

## AI Text Streaming Contract

- Temporary AI and saved AI text requests attempt SSE streaming first (`stream=true`).
- Streaming event envelope is:
  - `delta`: incremental assistant text chunk (`{ "text": "..." }`).
  - `done`: final assistant payload (`{ "content": "..." }` in temporary AI, `{ "message_id": "...", "content": "..." }` in saved AI).
  - `error`: streaming failure payload (`{ "error": "..." }`).
- Saved AI persistence semantics remain unchanged:
  - user text row is inserted before model call,
  - assistant row is inserted exactly once after streamed completion.
- Fallback behavior:
  - If stream fails before any `delta`, clients retry using existing JSON flow.
  - If stream fails after one or more `delta` events, client shows interruption state and does not auto-retry to avoid duplicate assistant rows.

## AI Audio Input Flow

1. User taps the mic button in temporary or saved AI chat.
2. Client records audio and sends raw audio blob directly to the matching audio API route.
3. UI shows a playable user voice bubble immediately after send (local blob for temporary chat, optimistic pending bubble for saved chat).
4. Server-side route transcribes audio and uses the transcription as the latest user message content for prompt construction.
5. Temporary AI updates the same local voice bubble with transcription status/content and appends assistant response.
6. Saved AI inserts a user row in `ai_chat_messages` with `audio_path`, `transcription_status='processing'`, and optional `client_audio_id`, then updates that row to `transcription_status='ready'` with transcript content and inserts assistant response.
7. `CC` transcript toggle is shown on voice bubbles only after transcription is ready and transcript text exists.

Notes:
- AI chat inputs no longer use inline "record -> local transcription preview -> confirm send".
- Real-time dictation is intentionally out of scope for this workflow.

## Playground Composer Audio Flow

1. On `/play/*` routes other than `Speech to Text`, the shared composer includes a mic button.
2. Client records audio and sends raw audio with active-tool metadata to `POST /api/playground/audio`.
3. Server runs the selected tool flow (Translate/Alternatives/Correction/Scale/Text-to-Speech) directly from audio input and returns tool-specific output.
4. Client renders tool output directly (or starts playback for TTS) without inline transcription preview/confirm in the composer.
5. Standalone `Speech to Text` keeps its own in-panel recording controls and transcript output.

## Personal/Group Unlocked Text Flow

1. Sender inserts message.
2. Receiver-side flow resolves translation when language differs.
3. Receiver-side flow resolves scaling when proficiency is set.
4. Display uses final receiver text.
5. Optional read-aloud uses `/api/tts`.

## Personal/Group Unlocked Audio Flow

1. Sender uploads source audio to `voice-messages`.
2. Sender inserts message with `processing_status='processing'`.
3. Sender triggers `POST /api/voice-message/finalize`.
4. Finalize route transcribes once.
5. For each target recipient:
   - Translate when needed.
   - Scale when needed.
   - Try TTS synthesis/upload.
   - Write `message_voice_renderings` row (insert, or update on unique conflict).
6. Finalize route marks message `ready` after recipient rows are persisted.

## Audio Failure Handling

- Fatal failure (for example: auth failure, missing message, source audio download failure, transcription failure):
  - Message is marked `failed`.
- Recipient-level transform/TTS failure:
  - Message remains `ready`.
  - Recipient rendering row is still persisted with best available final text.
  - Rendering `processing_status='failed'` and `error_message` are stored.
  - Receiver still sees transcript/final text fallback even when synthesized playback is unavailable.

## UI Visibility Rules

- Conversation participants can see message rows in `processing`, `ready`, and `failed` states.
- Incoming unlocked audio playback requires recipient rendering `processing_status='ready'`.
- If recipient rendering is `failed`, transcript/final text remains visible as fallback.
- Voice transcript toggle (`CC`) is shown when playback is available.
- For unlocked voice messages, sender-side `CC` is shown once transcription is ready on the message row (`messages.original_text`).

## Realtime Rendering Contract

- Personal/group chat must subscribe to `messages` (`INSERT`/`UPDATE`) on a dedicated realtime channel.
- Translation/scaling/correction/voice-rendering subscriptions are optional enhancement channels and must not block core message rendering.
