-- Allow AI chat owners to clear a session by deleting their own session messages.
drop policy if exists "ai_chat_messages_delete" on public.ai_chat_messages;

create policy "ai_chat_messages_delete"
on public.ai_chat_messages
as permissive
for delete
to public
using (
  exists (
    select 1
    from public.ai_chat_sessions s
    where s.id = ai_chat_messages.session_id
      and s.user_id = auth.uid()
  )
);
