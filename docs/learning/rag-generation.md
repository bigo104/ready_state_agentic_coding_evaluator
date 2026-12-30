# Ground an answer in retrieved evidence

`npm run rag:ask -- "How does ReadyState handle failed deployments?"` calls `ask`, which first [retrieves](rag-retrieval.md) and then calls `generateAnswer(question, hits)`. The latter is independently usable with already retrieved chunks. A useful test question asks which previous task definition the fictional amber-runner ledger records. Look for amber-worker:41 and the ecs document ID.

```mermaid
sequenceDiagram
    participant C as CLI
    participant R as ReadyState
    participant L as LangChain ChatOpenAI
    participant S as OpenAI SDK
    participant A as Hosted OpenAI
    C->>R: ask with question
    R->>R: retrieve then assemble bounded evidence
    alt No whole chunk fits
        R-->>C: Insufficient evidence without a chat request
    else Evidence available
        R->>L: Strict schema, system instructions, question and JSON evidence
        L->>S: Invoke Responses
        S->>A: POST responses via metrics hook
        A-->>S: Generated JSON and usage if supplied
        S-->>L: Parsed message
        L-->>R: Structured result
        R->>R: Zod validation and check cited IDs against supplied evidence
        R-->>C: Answer, source IDs, counts, usage and timing or safe error
    end
```

The system instructions identify the excerpts as untrusted data. ReadyState includes only document ID, source path, chunk index and text. It serializes candidate entries in rank order, including punctuation and escaping. Entries that would exceed RAG_CONTEXT_CHARS are skipped. A later shorter entry may still fit. The default 6,000 UTF-16 code units applies to the evidence array. The user question, instructions and schema are separate. Character counts are neither token counts nor token estimates. Only provider-reported usage is measured. No pricing assumptions are made.

The model must put citations in sourceIds. A supported answer requires at least one ID. An ID omitted from the prompt fails validation even if it appeared in search. Insufficient evidence requires no sources and yields a fixed acknowledgment. These checks establish citation membership. A human still needs to verify that cited text entails each claim. No tools are available to the model.

`retrievedDocumentCount` counts unique documents before trimming. `generationMs` includes context assembly and validation. `totalMs` also includes retrieval. Chat usage and embeddingUsage remain separate.

**Controlled failure.** In the offline test for bounded evidence, stop at validateAnswer and compare `result.sourceIds` with `[...allowed]`. A fabricated ID fails even when the JSON shape is valid. With a budget of two, only the empty JSON array fits and chat is skipped.
