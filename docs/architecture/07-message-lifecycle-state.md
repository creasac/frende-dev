```mermaid
flowchart LR
  classDef state fill:#f8fafc,stroke:#334155,color:#0f172a;
  classDef success fill:#ecfeff,stroke:#0891b2,color:#083344;
  classDef fail fill:#fff1f2,stroke:#be123c,color:#881337;

  subgraph chat["Chat Message Lifecycle"]
    cDraft[Draft]
    cProc[Processing]
    cReady[Ready]
    cFail[Failed]
    cDraft -->|Text send| cReady
    cDraft -->|Voice send, bypass=true| cReady
    cDraft -->|Voice send, bypass=false| cProc
    cProc -->|Finalize success| cReady
    cProc -->|Fatal finalize error| cFail
  end

  subgraph voice["Voice Rendering Lifecycle (per recipient)"]
    vPending[Pending]
    vReady[Ready]
    vFail[Failed]
    vPending -->|Translate/scale/TTS success| vReady
    vPending -->|Transform or TTS failure| vFail
    vFail -->|Retry upsert success| vReady
  end

  subgraph ai["Saved AI Audio User Message Lifecycle"]
    aProc[processing]
    aReady[ready]
    aFail[failed]
    aProc -->|Transcription success| aReady
    aProc -->|Transcription failure| aFail
  end

  class cDraft,cProc,vPending,aProc state
  class cReady,vReady,aReady success
  class cFail,vFail,aFail fail
```
