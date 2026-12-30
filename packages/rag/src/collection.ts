import { type Store, RagError } from "./client.js";
export const owner = "readystate-fixtures-v1";
export const owned = { key: "owner", match: { value: owner } };

async function collectionInfo(store: Store) {
  const { client, name, embeddingModel, embeddingDimensions } = store;
  const { exists } = await client.collectionExists(name);
  if (!exists)
    return { name, exists: false, embeddingModel, embeddingDimensions };
  const { config, status } = await client.getCollection(name);
  const vectors = config.params.vectors;
  // Equal vector widths alone cannot establish a shared embedding space.
  const compatible =
    vectors?.size === embeddingDimensions &&
    vectors.distance === "Cosine" &&
    config.metadata?.embeddingModel === embeddingModel;

  return {
    name,
    exists: true,
    status,
    vectors,
    storedModel: config.metadata?.embeddingModel,
    embeddingModel,
    embeddingDimensions,
    compatible,
  };
}

export async function collectionStatus(store: Store) {
  const info = await collectionInfo(store);
  if (!info.exists) return { ...info, count: undefined };
  const { count } = await store.client.count(store.name, { exact: true });
  return { ...info, count };
}

export async function checkCollection(store: Store) {
  const info = await collectionInfo(store);
  if (!info.exists)
    throw new RagError("Collection missing. Run npm run rag:ingest first.");
  if (!info.compatible)
    throw new RagError(
      "Incompatible collection. Check model, dimensions and Cosine distance with rag:status. Choose a new QDRANT_COLLECTION or restore the original settings.",
    );
}
export async function ensureCollection(store: Store) {
  const { client, name, embeddingModel, embeddingDimensions } = store;
  if (!(await client.collectionExists(name)).exists) {
    // The 1.16 wrapper drops metadata. Its native OpenAPI method forwards it.
    await client.api().createCollection({
      collection_name: name,
      vectors: { size: embeddingDimensions, distance: "Cosine" },
      metadata: { embeddingModel },
    });
  }
  await checkCollection(store);
}
export async function inspect(store: Store) {
  await checkCollection(store);
  const { points } = await store.client.scroll(store.name, {
    filter: { must: [owned] },
    limit: 3,
    with_payload: true,
    with_vector: true,
  });
  return points.map(({ id, payload, vector }) => {
    if (!Array.isArray(vector))
      throw new RagError("Expected an unnamed dense vector");
    return {
      id,
      payload,
      dimensions: vector.length,
      preview: vector.slice(0, Math.min(5, vector.length - 1)),
    };
  });
}
