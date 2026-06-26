```mermaid
flowchart LR
  classDef user fill:#f8fafc,stroke:#334155,color:#0f172a;
  classDef app fill:#eef2ff,stroke:#4f46e5,color:#1e1b4b;
  classDef infra fill:#ecfeff,stroke:#0891b2,color:#083344;
  classDef external fill:#fefce8,stroke:#a16207,color:#713f12;

  guest[Guest]
  member[Authenticated User]

  subgraph web[Frende Web App]
    ui[Next.js UI<br/>Home AI • Chat • Playground • Discover • Profile • Settings]
    gate[Session Gate<br/>proxy.ts + updateSession]
    api[API Routes<br/>/app/api/*]
  end

  supabase[Supabase<br/>Auth • Postgres/RLS • Realtime • Storage]
  gemini[Gemini API]
  edge[Edge TTS]

  guest --> ui
  member --> ui
  ui --> gate
  ui --> api
  ui <--> supabase
  gate --> supabase
  api --> supabase
  api --> gemini
  api --> edge

  class guest,member user
  class ui,gate,api app
  class supabase infra
  class gemini,edge external
```
