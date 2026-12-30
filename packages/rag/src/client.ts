import { QdrantClient } from "@qdrant/js-client-rest";
import { storage, readConfig } from "@readystate/config";

export function connect() {
  const settings = readConfig(storage);
  return {
    client: new QdrantClient({
      url: settings.QDRANT_URL,
      checkCompatibility: false,
      timeout: 10000,
    }),
    name: settings.QDRANT_COLLECTION,
    embeddingModel: settings.OPENAI_EMBEDDING_MODEL,
    embeddingDimensions: settings.OPENAI_EMBEDDING_DIMENSIONS,
  };
}
export type Store = ReturnType<typeof connect>;
export class RagError extends Error {}
