// Loads the search index built by `npm run rag:build` (server-side only).
// Literal paths so the bundler traces exactly these files into the deployment.

import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import type { Chunk } from "./chunk.ts";
import { decodeEmbedding, type SearchChunk } from "./search.ts";

interface IndexFile {
  model: string;
  builtAt: string;
  chunks: (Chunk & { embedding: string })[];
}

let cached: { mtimeMs: number; chunks: SearchChunk[] } | null = null;

/**
 * All passages with their embeddings, decoded once and kept in memory. Reloads when the
 * file changes, so `npm run rag:build` takes effect without restarting the server.
 */
export function loadIndex(): SearchChunk[] {
  const path = join(process.cwd(), "data/rag/index.json");
  const { mtimeMs } = statSync(path);
  if (cached?.mtimeMs === mtimeMs) return cached.chunks;
  const file = JSON.parse(readFileSync(path, "utf8")) as IndexFile;
  const chunks = file.chunks.map((c) => ({ ...c, embedding: decodeEmbedding(c.embedding) }));
  cached = { mtimeMs, chunks };
  return chunks;
}

/** Full text of each corpus file, keyed by file id (e.g. "ucla", "uc-systemwide"). */
export function loadDocs(): Record<string, string> {
  return JSON.parse(readFileSync(join(process.cwd(), "data/rag/docs.json"), "utf8")) as Record<
    string,
    string
  >;
}
