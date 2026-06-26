-- Allow AI chat owners to update their own session messages (used by audio transcription lifecycle).
drop policy if exists "ai_chat_messages_update" on public.ai_chat_messages;

create policy "ai_chat_messages_update"
on public.ai_chat_messages
as permissive
for update
to public
using (
  exists (
    select 1
    from public.ai_chat_sessions s
    where s.id = ai_chat_messages.session_id
      and s.user_id = auth.uid()
  )
)
with check (
  exists (
    select 1
    from public.ai_chat_sessions s
    where s.id = ai_chat_messages.session_id
      and s.user_id = auth.uid()
  )
);
