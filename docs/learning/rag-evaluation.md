# Evaluate retrieval independently

`npm run rag:evaluate` reads [15 labeled cases](../../evaluations/datasets/retrieval.json). Each row contains a question and a list of relevant document IDs. Thirteen questions have known sources. Two deliberately lack evidence. This is a small regression dataset, not a benchmark of general knowledge.

```mermaid
sequenceDiagram
    participant N as Node fs
    participant R as ReadyState evaluator
    participant L as LangChain and OpenAI SDK
    participant A as Hosted OpenAI
    participant Q as Qdrant
    R->>N: Read dataset
    N-->>R: JSON validated locally with Zod
    loop Each question
        R->>Q: Check collection
        R->>L: Embed question only
        L->>A: POST embeddings
        A-->>L: Query vector
        L-->>R: Coordinates
        R->>Q: Search top K
        Q-->>R: Ranked chunks
        alt Known evidence
            R->>R: Score positions and distinct matching IDs
        else No evidence expected
            R->>R: Record candidate IDs and top score separately
        end
    end
    R->>R: Print tables and averages
```

Let K be the requested number of chunk slots, E the set of expected document IDs and M the distinct expected IDs found in the first K slots. Duplicate chunks consume slots without earning duplicate credit. Fewer than K returned chunks leave empty slots. For cases with nonempty E, average each metric over questions with equal weight.

| Metric                    | Per-question calculation                               | Interpretation                                         |
| ------------------------- | ------------------------------------------------------ | ------------------------------------------------------ |
| Hit rate at K             | 1 if M is nonempty, otherwise 0                        | Did any relevant source appear?                        |
| Recall at K               | size(M) / size(E)                                      | How much expected evidence was found?                  |
| Precision at K            | size(M) / K                                            | How many slots contributed distinct relevant evidence? |
| Mean reciprocal rank      | 1 / first relevant one-based rank, or 0 for a miss     | How early does useful evidence appear?                 |
| Average retrieval latency | Sum of retrievalMs divided by case count in each group | Mean vector search time, excluding query embedding     |

**Worked example only.** For expected [ecs, alb] and returned [ui, ecs, ecs] at K = 3, the hit is 1, recall 1/2, precision 1/3 and reciprocal rank 1/2. See the offline scoreAtK test. These numbers describe an artificial example.

For empty E there is no recall denominator. Inspect nearest candidates and scores in the separate table. Search has no minimum score, so unrelated text can still be returned. The evaluation does not test answer abstention or invoke a chat model. Expect 15 paid query embeddings per complete live run. Keep dataset, model, collection and chunk settings fixed when comparing K.

**Debug.** Break on `const first` in evaluation.ts. Watch `ranked` (string array), `[...matches]` (distinct IDs) and then `first` (zero-based number, −1 on a miss).
