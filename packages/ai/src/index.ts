import { createChatClient, createEmbeddingClient } from "./openai.js";
import { measure } from "./metrics.js";
import { z } from "zod";
import { documents, preview, query, rank } from "./similarity.js";

export const assessment = z.object({
  risk: z.enum(["low", "medium", "high"]),
  reason: z.string().trim().min(1),
});
const prompt =
  "Assess the risk of deploying an untested database migration in one sentence.";

export async function generate(structured: boolean) {
  const { client, metrics } = createChatClient();
  const operation = structured ? "structured" : "chat";

  return measure(operation, metrics, async () => {
    if (structured) {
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

async function embed(operation: string, input: string | string[]) {
  const { client, dimensions, metrics } = createEmbeddingClient();

  return measure(operation, metrics, async () => {
    const vectors =
      typeof input === "string"
        ? [await client.embedQuery(input)]
        : await client.embedDocuments(input);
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
  const single = similarity
    ? undefined
    : await embed("single", [documents[0]!.text]);
  const batch = similarity ? documents : documents.slice(1);
  const vectors = await embed(
    "batch",
    batch.map((d) => d.text),
  );
  const target = (await embed("query", query))[0]!;
  const search = { query, ...preview(target) };
  if (similarity) {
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
