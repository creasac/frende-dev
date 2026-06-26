alter table public.ai_chat_messages
  add column if not exists audio_path text,
  add column if not exists transcription_status text not null default 'ready',
  add column if not exists client_audio_id text;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'ai_chat_messages_transcription_status_check'
      and conrelid = 'public.ai_chat_messages'::regclass
  ) then
    alter table public.ai_chat_messages
      add constraint ai_chat_messages_transcription_status_check
      check (transcription_status = any (array['processing'::text, 'ready'::text, 'failed'::text]));
  end if;
end
$$;

create index if not exists idx_ai_chat_messages_audio_path
  on public.ai_chat_messages (audio_path)
  where audio_path is not null;

create index if not exists idx_ai_chat_messages_client_audio_id
  on public.ai_chat_messages (session_id, client_audio_id)
  where client_audio_id is not null;
