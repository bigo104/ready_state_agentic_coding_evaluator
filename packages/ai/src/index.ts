import { createChatClient, createEmbeddingClient } from "./openai.js";
import { measure } from "./metrics.js";
import { z } from "zod";
import { documents, preview, query, rank } from "./similarity.js";

// The same schema describes the requested response and checks it locally.
// Trimming before the length check rejects whitespace-only explanations.
export const assessment = z.object({
  risk: z.enum(["low", "medium", "high"]),
  reason: z.string().trim().min(1),
});
const prompt =
  "Assess the risk of deploying an untested database migration in one sentence.";

// Build the client first. measure() then invokes our callback, awaits its
// result, logs the operation and forwards the text or validated assessment.
export async function generate(structured: boolean) {
  const { client, metrics } = createChatClient();
  const operation = structured ? "structured" : "chat";

  return measure(operation, metrics, async () => {
    if (structured) {
      // withStructuredOutput prepares a runnable. Only invoke sends the
      // prompt and schema. A parse failure rejects the measured operation.
      const result = await client
        .withStructuredOutput(assessment, {
          name: "assessment",
          method: "jsonSchema",
          strict: true,
        })
        .invoke(prompt);
      return assessment.parse(result);
    }
    const result = await client.invoke(prompt);
    if (!result.text.trim()) throw new Error("Empty model response");
    return result.text;
  });
}

// One logical embedding operation per call. Keep a uniform number[][] shape
// so validation and the caller can work with one row per input text.
async function embed(operation: string, input: string | string[]) {
  const { client, dimensions, metrics } = createEmbeddingClient();

  return measure(operation, metrics, async () => {
    // embedQuery takes one search string and resolves to number[]. Wrap
    // that vector in an outer array. embedDocuments takes string[] and
    // returns number[][] in input order, even for a single document.
    const vectors =
      typeof input === "string"
        ? [await client.embedQuery(input)]
        : await client.embedDocuments(input);
    // Check row count, coordinates per row and finite values before
    // measure() reports success. Semantic compatibility relies on the model.
    if (
      vectors.length !== (typeof input === "string" ? 1 : input.length) ||
      vectors.some((v) => v.length !== dimensions || !v.every(Number.isFinite))
    )
      throw new RangeError("Invalid embedding response");
    return vectors;
  });
}

export async function embedExample(similarity: boolean) {
  const start = performance.now();
  // The embeddings demo sends [deploy] alone, then [database, ui].
  // Similarity skips that first call and sends all documents together so
  // vectors[i] still belongs to documents[i] when rank attaches IDs.
  const single = similarity
    ? undefined
    : await embed("single", [documents[0]!.text]);
  const batch = similarity ? documents : documents.slice(1);
  const vectors = await embed(
    "batch",
    batch.map((d) => d.text),
  );
  // Unwrap the one query row. Keep the full vector for ranking and
  // expose only a preview for console output.
  const target = (await embed("query", query))[0]!;
  const search = { query, ...preview(target) };
  if (similarity) {
    // Local comparison uses the same target for every row. This outer
    // timer includes client setup, both requests and sorting.
    const results = rank(vectors, target);
    return {
      search,
      results,
      durationMs: Math.round(performance.now() - start),
    };
  }
  return {
    single: { id: documents[0]!.id, ...preview(single![0]!) },
    batch: batch.map(({ id }, i) => ({ id, ...preview(vectors[i]!) })),
    search,
  };
}

export { createChatClient, createEmbeddingClient, measure };
