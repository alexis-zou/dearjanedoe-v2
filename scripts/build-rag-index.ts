// Builds the search index (steps 2–4 of RAG). Run after any change to content/corpus/:
//
//   npm run rag:build
//
// 1. Reads every content/corpus/*.md file.
// 2. Cuts each into passages (lib/rag/chunk.ts).
// 3. Embeds every passage through Hopscotch (lib/rag/embed.ts).
// 4. Writes data/rag/index.json (passages + embeddings, used by /api/chat) and
//    data/rag/docs.json (each file's full text, used by the University Navigator page).
//
// Needs HOPSCOTCH_API_KEY (read from .env.local by the npm script). Costs well under $1.

import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chunkMarkdown, type Chunk } from "../lib/rag/chunk.ts";
import { EMBED_BATCH, EMBED_MODEL, embed } from "../lib/rag/embed.ts";
import { encodeEmbedding } from "../lib/rag/search.ts";

const root = process.cwd();
const corpusDir = join(root, "content/corpus");
const outDir = join(root, "data/rag");

const apiKey = process.env.HOPSCOTCH_API_KEY;
if (!apiKey) {
  console.error("HOPSCOTCH_API_KEY is not set (put it in .env.local).");
  process.exit(1);
}

const files = readdirSync(corpusDir).filter((f) => f.endsWith(".md")).sort();
const docs: Record<string, string> = {};
const chunks: Chunk[] = [];
for (const file of files) {
  const source = file.replace(/\.md$/, "");
  const markdown = readFileSync(join(corpusDir, file), "utf8");
  docs[source] = markdown;
  const fileChunks = chunkMarkdown(source, markdown);
  chunks.push(...fileChunks);
  console.log(`${source.padEnd(18)} ${String(fileChunks.length).padStart(3)} passages`);
}

const embeddings: string[] = [];
for (let i = 0; i < chunks.length; i += EMBED_BATCH) {
  const batch = chunks.slice(i, i + EMBED_BATCH);
  const vectors = await embed(batch.map((c) => c.text), "search_document", apiKey);
  embeddings.push(...vectors.map(encodeEmbedding));
  console.log(`embedded ${Math.min(i + EMBED_BATCH, chunks.length)}/${chunks.length}`);
}

mkdirSync(outDir, { recursive: true });
writeFileSync(
  join(outDir, "index.json"),
  JSON.stringify({
    model: EMBED_MODEL,
    builtAt: new Date().toISOString(),
    chunks: chunks.map((c, i) => ({ ...c, embedding: embeddings[i] })),
  }),
);
writeFileSync(join(outDir, "docs.json"), JSON.stringify(docs, null, 1));
console.log(`\nWrote data/rag/index.json (${chunks.length} passages, ${files.length} files) and docs.json`);
