```mermaid
flowchart TB
  classDef client fill:#f8fafc,stroke:#334155,color:#0f172a;
  classDef server fill:#eef2ff,stroke:#4f46e5,color:#1e1b4b;
  classDef data fill:#ecfeff,stroke:#0891b2,color:#083344;
  classDef ext fill:#fefce8,stroke:#a16207,color:#713f12;
  classDef gate fill:#fff7ed,stroke:#c2410c,color:#7c2d12;

  subgraph access[Access Control]
    mw[proxy.ts + updateSession]
    publicRoutes["Public routes<br/>/ • /play/* • /discover • /login • /signup • /api/*"]
    protectedRoutes["Protected routes<br/>/chat* • /profile/[username] • /settings"]
  end

  subgraph browser[Browser]
    shell[AppShell]
    chat[Chat UI<br/>MessageList • MessageInput]
    aiUI[AI Chat UI]
    play[Playground UI]
    temp[Home Temporary AI]
    queues[Retry Queues<br/>apiRequestQueue • transcriptionQueue]
  end

  subgraph server[Next.js Runtime]
    pages[Server Components / Pages]
    api[API Routes]
    chatLib[lib/chat/*]
    aiLib[lib/ai/*]
    guard[abuse-guard]
  end

  subgraph supabase[Supabase]
    auth[Auth]
    db[Postgres + RLS]
    rt[Realtime Channels]
    storage[voice-messages bucket]
  end

  gemini[Gemini]
  edge[Edge TTS]

  mw --> publicRoutes
  mw --> protectedRoutes
  protectedRoutes --> auth

  shell --> chat
  shell --> aiUI
  shell --> play
  shell --> temp
  chat --> chatLib
  chat --> rt
  aiUI --> rt
  play --> api
  temp --> api
  queues --> api

  pages --> db
  api --> guard
  api --> aiLib
  api --> db
  api --> storage
  chatLib --> db
  chatLib --> api
  api --> gemini
  api --> edge

  class shell,chat,aiUI,play,temp,queues client
  class pages,api,chatLib,aiLib,guard server
  class auth,db,rt,storage data
  class gemini,edge ext
  class mw,publicRoutes,protectedRoutes gate
```
