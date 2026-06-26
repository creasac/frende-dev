<h2 align="center" style="border-bottom:0;margin:0;padding:0;"></br>FRENDE CHAT WORKFLOW WITH GEMINI 3</br></br></h2>

```mermaid
flowchart LR
  A[Message</br>created]

  subgraph G["Gemini 3"]
    direction LR

    subgraph S[Sender branch]
      direction TB
      SA{Auto-correction<br/>on?}
      AC[Auto-correct]
      SA -->|Yes| AC
    end

    subgraph R[Receiver branch]
      direction TB
      AI{Audio<br/>input}
      T[Transcribe]
      X[Text]
      L[Detect<br/>language]
      M{Language<br/>mismatch}
      TR[Translate]
      V{Receiver<br/>level set}
      SC[Scale]
      TS[TTS]

      AI -->|Yes| T --> X
      AI -->|No| X

      X --> SA
      X --> L

      L --> M
      M -->|Yes| TR
      TR --> V
      M -->|No| V

      V -->|Yes| SC --> TS
      V -->|No| TS
    end
  end

  A --> AI
  TS --> D[Message</br>delivered]

  style S fill:#e8f1ff,stroke:#3b82f6,color:#1e3a8a
  style R fill:#eff6ff,stroke:#1d4ed8,color:#1e3a8a

  style A fill:#ecfdf5,stroke:#059669,color:#065f46
  style D fill:#ecfdf5,stroke:#059669,color:#065f46

  style AI fill:#fff7ed,stroke:#ea580c,color:#9a3412
  style SA fill:#fff7ed,stroke:#ea580c,color:#9a3412
  style M fill:#fff7ed,stroke:#ea580c,color:#9a3412
  style V fill:#fff7ed,stroke:#ea580c,color:#9a3412

  style AC fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
  style T fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
  style X fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
  style L fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
  style TR fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
  style SC fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
  style TS fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
```
