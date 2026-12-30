import { ChatOpenAI, OpenAIEmbeddings } from "@langchain/openai";
import { chat, embeddings, readConfig } from "@readystate/config";
import type { RequestMetrics } from "./metrics.js";

// LangChain passes these options to the OpenAI SDK. Building the options
// captures this operation's metrics reference without making a request.
function createConfiguration(metrics: RequestMetrics) {
  return {
    baseURL: "https://api.openai.com/v1",
    fetch: async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
      // The SDK calls this hook when LangChain invokes a model method.
      // Delegate to global fetch (mocked in tests). HTTP errors still return
      // a Response, so record status before deciding whether to read JSON.
      metrics.requests = (metrics.requests ?? 0) + 1;
      const response = await fetch(input, init);
      metrics.status = response.status;
      if (response.ok) {
        // A body stream can be consumed once. clone() branches it before
        // json() drains our copy. This buffers extra data for small demos.
        // OpenAI supplies usage alongside the payload. LangChain's embedding
        // methods expose only the vectors, so capture usage here when present.
        const body = await response.clone().json();
        metrics.usage = body.usage;
        // Retain every reported usage when LangChain splits a document batch.
        if (body.usage != null)
          (metrics.usageByRequest ??= []).push(body.usage);
        metrics.responseModel = body.model;
      }
      // The SDK parses the original body (including error responses).
      // LangChain converts the SDK result to a message or embedding arrays.
      return response;
    },
  };
}

// Validate only chat settings and select Responses. Each factory call starts
// with just the requested model. Return the very object the hook will update
// so measure() can observe those writes after the callback settles.
export function createChatClient() {
  const { OPENAI_API_KEY: apiKey, OPENAI_CHAT_MODEL: model } = readConfig(chat);
  const metrics: RequestMetrics = { model };
  const client = new ChatOpenAI({
    apiKey,
    model,
    configuration: createConfiguration(metrics),
    useResponsesApi: true,
    maxRetries: 0,
    timeout: 60000,
  });
  return { client, metrics };
}

// Each single, batch or query call gets fresh metrics and a client configured
// for floating-point vectors. Return dimensions for local shape validation.
export function createEmbeddingClient() {
  const {
    OPENAI_API_KEY: apiKey,
    OPENAI_EMBEDDING_MODEL: model,
    OPENAI_EMBEDDING_DIMENSIONS: dimensions,
  } = readConfig(embeddings);
  const metrics: RequestMetrics = { model };
  const client = new OpenAIEmbeddings({
    apiKey,
    model,
    dimensions,
    configuration: createConfiguration(metrics),
    encodingFormat: "float",
    maxRetries: 0,
    timeout: 60000,
  });
  return { client, dimensions, metrics };
}
