import { ChatOpenAI, OpenAIEmbeddings } from "@langchain/openai";
import { chat, embeddings, readConfig } from "@readystate/config";
import { z } from "zod";
import { documents, preview, query, rank } from "./similarity.js";

export const assessment = z.object({
  risk: z.enum(["low", "medium", "high"]),
  reason: z.string().trim().min(1),
});
const prompt =
  "Assess the risk of deploying an untested database migration in one sentence.";

// Each example operation makes one request. LangChain discards embedding usage,
// so inspect a clone without consuming the body needed by the SDK.
async function measure<T>(
  operation: string,
  model: string,
  invoke: (configuration: {
    baseURL: string;
    fetch: typeof fetch;
  }) => Promise<T>,
) {
  const start = performance.now();
  let usage: unknown;
  let responseModel: string | undefined;
  let status: number | undefined;
  const configuration = {
    baseURL: "https://api.openai.com/v1",
    fetch: async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
      const response = await fetch(input, init);
      status = response.status;
      if (response.ok) {
        const body = (await response.clone().json()) as {
          usage?: unknown;
          model?: string;
        };
        usage = body.usage;
        responseModel = body.model;
      }
      return response;
    },
  };
  const metrics = () => ({
    operation,
    model,
    responseModel,
    status,
    durationMs: Math.round(performance.now() - start),
    usage,
  });
  try {
    const value = await invoke(configuration);
    console.log(JSON.stringify({ ...metrics(), success: true }));
    return value;
  } catch (error) {
    // SDK errors can include authorization details and request bodies.
    console.error(
      JSON.stringify({
        ...metrics(),
        success: false,
        category: error instanceof Error ? error.constructor.name : "Unknown",
      }),
    );
    throw new Error("OpenAI operation failed");
  }
}

export async function generate(structured: boolean) {
  const { OPENAI_API_KEY: apiKey, OPENAI_CHAT_MODEL: model } = readConfig(chat);
  return measure(
    structured ? "structured" : "chat",
    model,
    async (configuration) => {
      const client = new ChatOpenAI({
        apiKey,
        model,
        configuration,
        useResponsesApi: true,
        maxRetries: 0,
        timeout: 60000,
      });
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
    },
  );
}

export async function embedExample(similarity: boolean) {
  const {
    OPENAI_API_KEY: apiKey,
    OPENAI_EMBEDDING_MODEL: model,
    OPENAI_EMBEDDING_DIMENSIONS: dimensions,
  } = readConfig(embeddings);
  const embed = (operation: string, input: string | string[]) =>
    measure(operation, model, async (configuration) => {
      const client = new OpenAIEmbeddings({
        apiKey,
        model,
        dimensions,
        configuration,
        encodingFormat: "float",
        maxRetries: 0,
        timeout: 60000,
      });
      const vectors =
        typeof input === "string"
          ? [await client.embedQuery(input)]
          : await client.embedDocuments(input);
      if (
        vectors.length !== (typeof input === "string" ? 1 : input.length) ||
        vectors.some(
          (v) => v.length !== dimensions || !v.every(Number.isFinite),
        )
      )
        throw new RangeError("Invalid embedding response");
      return vectors;
    });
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
