import { ChatOpenAI, OpenAIEmbeddings } from "@langchain/openai";
import { chat, embeddings, readConfig } from "@readystate/config";
import type { RequestMetrics } from "./metrics.js";

function createConfiguration(metrics: RequestMetrics) {
  return {
    baseURL: "https://api.openai.com/v1",
    fetch: async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
      const response = await fetch(input, init);
      metrics.status = response.status;
      if (response.ok) {
        // LangChain returns only vectors for embeddings. Read a copy so the
        // SDK can still consume the original response.
        const body = await response.clone().json();
        metrics.usage = body.usage;
        metrics.responseModel = body.model;
      }
      return response;
    },
  };
}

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
