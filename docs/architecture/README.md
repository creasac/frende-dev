# Frende Architecture Diagrams

Each file is a standalone Mermaid diagram with a distinct purpose. The set is intentionally compact: no duplicated runtime flows and no orphaned detail views.

## Recommended Reading Order

- `01-system-context.md`: external actors/systems and top-level interactions.
- `02-application-topology.md`: runtime topology (UI/server/data), access control, and realtime placement.
- `03-domain-erd.md`: primary data model and key relationships.
- `04-chat-runtime-sequence.md`: chat runtime flow (text + voice + corrections).
- `05-ai-playground-runtime-sequence.md`: temporary AI, saved AI, and playground tool flows.
- `06-security-rls-boundaries.md`: RLS/storage/RPC boundaries and security invariants.
- `07-message-lifecycle-state.md`: message/audio processing lifecycle states.
- `08-chat-message-flow-simple.md`: compact end-to-end chat message flow (text + voice).

## Maintenance Rule

When architecture or runtime behavior changes, update the affected diagram(s) in this folder in the same change.
