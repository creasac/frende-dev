# Interface Decisions

This file is the canonical UI/UX decision log for Frende interfaces.
When UI layout, interaction patterns, or visual behavior changes, update this file in the same change.

## Chat Message Layout Baseline

Updated: 2026-02-12

- Message timestamp is shown on the right for both outgoing and incoming text messages.
- Message action controls (read-aloud, transcript `CC`, and lock indicator when applicable) appear to the left of the timestamp for both outgoing and incoming messages.
- Message text content is left-aligned for both outgoing and incoming message bubbles.
- Text message bubbles in chat surfaces use a wider container (`max-w-[80%]`) to match temporary AI chat readability.
- In saved AI sessions, assistant messages render markdown with the same renderer used by temporary AI chat.
- Audio player box dimensions remain unchanged; only text bubble width/layout is adjusted.
- Text read-aloud buttons are persistent (always visible) for both outgoing and incoming text messages.
- Outgoing text read-aloud icon color uses the same off-white tone as outgoing timestamp text.
- Incoming voice-player play/pause icon follows the same metadata tone as incoming timestamp/CC controls for consistency.
- In dark mode, outgoing voice play/pause icon uses the same tone as outgoing timestamp metadata.
- In dark mode, incoming voice play/pause icon uses the same metadata tone used by incoming timestamp/CC controls.
- In light mode, incoming voice waveform bars use darker gray tones than the bubble for higher contrast.
- Sent unlocked voice messages show a `CC` toggle for the sender once transcription is ready, using `messages.original_text`.
- In dark mode, incoming voice play icon and both time labels use the same tone as incoming text-message timestamp metadata (`gray-900/75` mapping).
- In dark mode, incoming waveform played segment uses a brighter tone for clearer progress visibility.
- In dark mode, sent and received waveform progress/fill tones are aligned for consistency (`gray-950` active, `gray-700/55` inactive).
- In dark mode, incoming read-aloud and `CC` button icons use the same visible metadata tone (`gray-900/75`) in chat and AI chat message bubbles.

## Surfaces Covered

- `components/chat/MessageList.tsx` (personal/group chat)
- `components/chat/VoiceMessagePlayer.tsx` (voice message metadata row)
- `components/ai/AiMessageList.tsx` (saved AI sessions)
- `components/ai/TemporaryAiMessageList.tsx` (temporary AI chat timestamp alignment)
- `components/chat/ConversationList.tsx` and `app/(app)/chat/ChatInterface.tsx` use plain off-white AI avatar chips (no azure/gradient tint) in conversation list rows and selected AI header.
- In `components/chat/ConversationList.tsx`, AI thread subtitle omits redundant `AI` text; it now shows only available response metadata (language/level).

## Playground Header And Feature Controls

Updated: 2026-02-14

- Playground title row (star icon + `Playground`) is positioned slightly higher by reducing top and section spacing.
- Playground header uses only the `Playground` title text (star icon removed) and sits higher to align with top-shell controls.
- The descriptive subtitle under the Playground title is removed.
- In Playground empty state, the standalone `frende` label is hidden while the subtitle `play with language tools in chat mode` remains centered.
- Playground feature switching uses a single dropdown above the composer, aligned left.
- The feature dropdown includes each feature icon + label and supports route switching between `/play/*`.
- Active feature selection in the dropdown uses the same azure blue fill as primary send actions.
- The feature dropdown opens upward (drop-up) so the option list stays in view near the bottom composer.
- Feature-specific additional settings render on the right side of the dropdown row when applicable (`Translate`, `Correction`, `Scale`, `Text to Speech`).
- When no additional setting applies, the feature dropdown stays compact on desktop and does not stretch to fill the row.
- Clicking the sidebar `Playground` button opens the Playground route with the feature dropdown expanded once for quick switching.
- Starting to type in the Playground composer automatically closes the feature dropdown.
- Playground uses a chat-thread surface for feature output, matching temporary AI chat message flow.
- Playground input uses the same chat-style bottom composer pattern as other chat surfaces (mic + rounded input + action button), with no lock toggle.
- The shared composer remains visible for every Playground feature, including `Speech to Text`.
- In Playground, the bottom control stack order is: feature dropdown row (left feature selector + right additional setting when applicable) -> input composer.
- Playground keeps keyboard flow focused on the input composer: after changing feature or selector controls, focus returns to the text input automatically.
- Playground renders user text/audio as outgoing chat messages and tool responses as assistant messages.
- Assistant Playground responses expose read-aloud controls in-message.
- `Translate` and `Alternatives` responses are split into separate assistant replies per variant for clearer comparison.
- `Correction` responses use markdown-focused review formatting with explicit fix diffs (`~~incorrect~~ -> corrected`) plus explanation sections.

## Playground Speech Tools

Updated: 2026-02-13

- Playground adds standalone `Speech to Text` and `Text to Speech` entries in the same feature selector alongside existing tools.
- The shared bottom composer microphone is available across all Playground features, including `Speech to Text`.
- On `Speech to Text`, voice input is transcribed and returned in chat as assistant text.
- On non-`Speech to Text` routes, mic-stop sends raw audio to the active Playground tool server route (no inline transcription preview/confirm step in composer).
- `Text to Speech` text sends do not call AI tool routes; they use Edge TTS playback directly from the sent text.

## Discover Header

Updated: 2026-02-09

- Discover page header mirrors Playground style: title-only `Discover People` (no leading icon), smaller `text-2xl`/`font-semibold`, and reduced top spacing.
- Discover header subtitle text under the title is removed.
- Discover cards no longer include an in-card `Start Chat` action; chat initiation flows through profile pages.
- On other users' profiles, the primary chat CTA label is `Chat` (text-only) instead of icon + `Start Chat`.
- Discover profile grid is limited to two cards per row to keep cards wider, and bio previews show up to three lines.

## Saved AI Chat Settings

Updated: 2026-02-13

- Saved AI chat settings include separate `Clear history` and `Delete chat` actions.
- `Clear history` removes session messages while keeping the same AI chat/session settings.
- `Delete chat` permanently removes the AI chat session and all associated messages.
- In saved AI chat, clicking the left header identity (`AI` avatar/name/meta) opens the AI settings popup (name/language/level/system prompt).
- In saved AI chat, the right header settings button opens only the `Clear history` and `Delete chat` actions popup.

## Group Chat Header Details

Updated: 2026-02-13

- In group chat, clicking the left header group identity opens a group details popup with participant list.
- Group details include each member's public profile info and show `Joined` date when participant `joined_at` exists.
- Group details popup is the entry point for `Add members`; group add-members is no longer in the right settings button popup.

## Chat Composer Hover Feedback

Updated: 2026-02-13

- Mic and send buttons in chat composers use the same lighter-azure hover treatment in light and dark modes for visible hover feedback.
- The composer mic button (idle state) shifts to the same lighter-azure hover with white icon/text for consistency with send actions.

## Form Input Focus Ring

Updated: 2026-02-14

- Global form-field focus behavior removes the extra Tailwind ring highlight on `input`, `textarea`, and `select`.
- Focused form fields retain their component-specific border-color behavior, but no additional outer light-blue focus ring is shown.

## AI Composer Audio Behavior

Updated: 2026-02-13

- In temporary and saved AI chat composers, mic-stop immediately sends the recorded audio to server audio routes.
- AI composers no longer show inline transcription preview/confirm UI before sending recorded audio.
- Sent AI voice messages render as playable bubbles immediately after send in both temporary and saved AI chat surfaces.
- AI voice-message transcript text is hidden behind the `CC` toggle and becomes available once transcription finishes (`ready` state).

## AI Text Streaming Feedback

Updated: 2026-02-17

- In temporary AI (`/`) and saved AI (`/chat/ai/*`) text flows, assistant responses render as a live streaming bubble while tokens arrive.
- The streaming assistant bubble replaces the generic standalone `Thinking...` placeholder for text requests.
- If a text stream is interrupted after partial output, the same assistant bubble keeps partial text and shows an inline interruption hint.
- If streaming fails before the first token, UI falls back to the existing non-stream request path and clears the temporary streaming bubble on success.
- AI request failures are shown only in the assistant reply area (where the response would appear); duplicate failure banners in top/header or composer surfaces are avoided.
- While AI responses stream, auto-scroll is constrained to each chat message-list container; app-shell/page-level scrolling should not be driven by streaming updates.

## App Shell Scroll Containment

Updated: 2026-02-17

- When `AppShell` is mounted, viewport-level scrolling is locked (`html`/`body` do not scroll).
- Conversation list, chat message lists, and Playground thread lists use overscroll containment so reaching list boundaries does not start page-level scrolling.
- Chat message auto-scroll uses container-scoped scrolling APIs and must not use ancestor/window-scrolling behavior.

## AI Markdown Rendering

Updated: 2026-02-16

- Assistant responses in temporary AI, saved AI, and Playground now render via a full markdown pipeline (`react-markdown` + GFM + math support).
- Heading markdown (for example `###`) renders as semantic heading elements inside assistant message bubbles.
- Math rendering supports `$...$`, `$$...$$`, `\\(...\\)`, and `\\[...\\]`; alternate delimiters are normalized before markdown parsing.
- Math delimiter normalization skips inline and fenced code blocks so code snippets stay literal.
- Markdown links allow `http`, `https`, `mailto`, and safe internal relative URLs (`/`, `./`, `../`, `#`, `?`); unsafe schemes remain non-clickable.

## Navigation Link Semantics

Updated: 2026-02-13

- Controls that navigate to full pages (not modal/pop-up actions) are implemented as links so users can open destinations in new tabs/windows.
- Sidebar top navigation (`Home`, `Playground`, `Discover`) uses link semantics.
- Profile destinations (discover cards, direct-message header avatar/name, current-user profile entry) use link semantics.
- Settings entry points that navigate to the settings page use link semantics.
- Playground feature selector entries use link semantics between `/play/*` routes.

## Light Theme Neutral Tone

Updated: 2026-02-14

- Light theme neutral surfaces are tuned slightly whiter/brighter while keeping the same warm hue direction.
- The adjustment applies to global neutral scale tokens (`gray-50` through `gray-300`) and light chat-surface background/row-state tokens.
- In light mode, standard form controls (`input`, `textarea`, `select` with `border-gray-*` styling) use a pure white fill for stronger interior contrast.
- Login and signup form fields explicitly preserve visible borders: light neutral borders in light mode and higher-contrast neutral borders in dark mode, so inputs remain distinguishable from auth-panel surfaces.
- Dark theme neutrals and behavior remain unchanged.
