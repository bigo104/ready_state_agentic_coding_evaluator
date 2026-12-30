import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { open, realpath } from "node:fs/promises";
import { resolve, parse } from "node:path";
import { RagError } from "./client.js";

// Only these synthetic files may leave the machine. No recursive scans.
export const fixtures = [
  "react.md",
  "redux.md",
  "rtk-query.md",
  "express.md",
  "apollo.md",
  "websocket.md",
  "mysql.md",
  "ecs.md",
  "alb.md",
  "cloudformation.md",
  "release.txt",
];
export const root = resolve(import.meta.dirname, "../../../knowledge/fixtures");
export function hash(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

export async function loadDocument(file: string) {
  if (!fixtures.includes(file) || !/^[-a-z0-9]+\.(md|txt)$/.test(file))
    throw new RagError("Unauthorized fixture");
  if ((await realpath(root)) !== root)
    throw new RagError("Fixture directory must not be a symlink");
  const sourcePath = "knowledge/fixtures/" + file;
  // Refuse symlink traversal at open time and check the opened file itself.
  const handle = await open(
    resolve(root, file),
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  );
  try {
    const stat = await handle.stat();
    if (!stat.isFile() || stat.nlink !== 1)
      throw new RagError("Expected a regular fixture file");
    const text = await handle.readFile("utf8");
    if (
      !text.trim() ||
      /-----BEGIN .*PRIVATE KEY-----|\bsk-[\w-]{16,}|\b(?:password|api[_-]?key|secret|authorization)\s*[:=]/i.test(
        text,
      )
    )
      throw new RagError("Empty or potentially sensitive fixture");
    return {
      documentId: parse(file).name,
      sourcePath,
      documentType: file.endsWith(".md") ? "markdown" : "text",
      contentHash: hash(text),
      text,
    };
  } finally {
    await handle.close();
  }
}
export type Document = Awaited<ReturnType<typeof loadDocument>>;
