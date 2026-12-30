import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";
import { type Document, hash } from "./loader.js";
import { owner } from "./collection.js";
import { z } from "zod";

export const payload = z.object({
  owner: z.literal(owner),
  documentId: z.string(),
  chunkId: z.uuid(),
  sourcePath: z.string(),
  documentType: z.string(),
  contentHash: z.string(),
  chunkIndex: z.int().nonnegative(),
  chunkCount: z.int().positive(),
  chunkSize: z.int(),
  chunkOverlap: z.int(),
  embeddingModel: z.string(),
  embeddingDimensions: z.int(),
  indexedAt: z.string(),
  text: z.string().min(1),
});
export type Chunk = z.infer<typeof payload>;
export type Settings = Pick<
  Chunk,
  "embeddingModel" | "embeddingDimensions" | "chunkSize" | "chunkOverlap"
>;

// Stable UUIDv8 from the source path and ordinal. Retrying replaces that slot.
export function pointId(path: string, index: number) {
  const h = hash(owner + ":" + path + ":" + index);
  return [
    h.slice(0, 8),
    h.slice(8, 12),
    "8" + h.slice(13, 16),
    "8" + h.slice(17, 20),
    h.slice(20, 32),
  ].join("-");
}

export async function splitDocument(doc: Document, settings: Settings) {
  const splitter = new RecursiveCharacterTextSplitter({
    chunkSize: settings.chunkSize,
    chunkOverlap: settings.chunkOverlap,
  });
  const texts = await splitter.splitText(doc.text);
  const indexedAt = new Date().toISOString();
  return texts.map((text, chunkIndex) =>
    payload.parse({
      ...doc,
      ...settings,
      owner,
      text,
      chunkIndex,
      chunkCount: texts.length,
      chunkId: pointId(doc.sourcePath, chunkIndex),
      indexedAt,
    }),
  );
}

export function unchanged(doc: Document, stored: Chunk[], settings: Settings) {
  return (
    stored.length > 0 &&
    stored.every(
      (c) =>
        c.contentHash === doc.contentHash &&
        c.documentId === doc.documentId &&
        c.chunkCount === stored.length &&
        c.chunkIndex < stored.length &&
        c.chunkId === pointId(doc.sourcePath, c.chunkIndex) &&
        c.embeddingModel === settings.embeddingModel &&
        c.embeddingDimensions === settings.embeddingDimensions &&
        c.chunkSize === settings.chunkSize &&
        c.chunkOverlap === settings.chunkOverlap,
    ) &&
    new Set(stored.map((c) => c.chunkIndex)).size === stored.length
  );
}
