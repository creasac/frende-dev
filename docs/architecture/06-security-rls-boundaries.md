```mermaid
flowchart LR
  classDef actor fill:#f8fafc,stroke:#334155,color:#0f172a;
  classDef scope fill:#ecfeff,stroke:#0891b2,color:#083344;
  classDef secure fill:#eef2ff,stroke:#4f46e5,color:#1e1b4b;
  classDef note fill:#fff7ed,stroke:#c2410c,color:#7c2d12;

  guest[Guest]
  user[Authenticated User]

  subgraph pub["Public Read Surface"]
    publicProfiles["public.public_profiles<br/>id • username • display_name • bio • avatar_url"]
  end

  subgraph chat["Participant-Only Chat Surface"]
    cp["conversations + conversation_participants"]
    msgs[messages]
    mt[message_translations]
    ms[message_scaled_texts]
    vr[message_voice_renderings]
  end

  subgraph ai["Owner-Only AI Surface"]
    as[ai_chat_sessions]
    am[ai_chat_messages]
    ac[ai_chat_message_corrections]
  end

  subgraph bucket["voice-messages Storage Policy"]
    upload["Upload path<br/><sender>/<conversation>/<file>"]
    final["Final audio path<br/><sender>/<message>/tts-<recipient>-<hash>.mp3"]
  end

  rpcP["RPC get_conversation_participants_secure()"]
  rpcPref["RPC get_conversation_participant_preferences_secure()"]
  helper["Helper can_sender_write_voice_rendering()"]

  inv1["Never read public profiles directly from public.profiles"]
  inv2["Translation/scaling inserts require participant + bypass=false"]
  inv3["voice-messages: upload owner-only, read participant-only"]
  inv4["ai_chat_messages update/delete: session owner only"]

  guest --> publicProfiles
  user --> publicProfiles

  user --> cp
  cp --> msgs
  msgs --> mt
  msgs --> ms
  msgs --> vr

  user --> as
  as --> am
  am --> ac

  user --> upload
  user --> final

  cp --> rpcP
  cp --> rpcPref
  vr --> helper

  publicProfiles --- inv1
  mt --- inv2
  upload --- inv3
  am --- inv4

  class guest,user actor
  class publicProfiles,cp,msgs,mt,ms,vr,as,am,ac,upload,final scope
  class rpcP,rpcPref,helper secure
  class inv1,inv2,inv3,inv4 note
```
