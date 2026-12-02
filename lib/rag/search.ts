// Step 5 of RAG: find the passages most relevant to the user's question.
//
// Hybrid search runs two rankings and merges them:
//   1. Keyword search (BM25): rewards passages that share the question's exact words,
//      weighting rare words ("no-contact", "amnesty") above common ones. Good for policy terms.
//   2. Meaning search (embeddings): every passage and the question are turned into a vector
//      of 1024 numbers; passages pointing in a similar direction (cosine similarity) mean
//      similar things, even with different words ("talk to someone privately" ≈ "confidential
//      advocate").
// Reciprocal rank fusion (RRF) combines them: each passage scores 1/(60 + rank) in each list,
// so one that ranks well in both rises to the top.
//
// Kept free of Next/SDK imports so it can be unit-tested with `node --test`.

import type { Chunk } from "./chunk.ts";

export interface SearchChunk extends Chunk {
  /** Unit-length embedding vector, or null when the index was built without embeddings. */
  embedding: Float32Array | null;
}

export interface SearchResult {
  chunk: SearchChunk;
  score: number;
}

const STOPWORDS = new Set(
  (
    "a an and are as at be been but by can could do does for from had has have how i if in " +
    "into is it its me my of on or our so that the their them then there these they this " +
    "to was we were what when where which who will with would you your about any not no " +
    "should"
  ).split(" "),
);

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length > 1 && !STOPWORDS.has(t));
}

/** BM25 scores for every chunk (same order as `chunks`). */
export function bm25Scores(query: string, chunks: Chunk[], k1 = 1.2, b = 0.75): number[] {
  const terms = [...new Set(tokenize(query))];
  const docs = chunks.map((c) => tokenize(c.text));
  const avgLen = docs.reduce((sum, d) => sum + d.length, 0) / Math.max(docs.length, 1);
  const docFreq = new Map<string, number>();
  for (const d of docs) for (const t of new Set(d)) docFreq.set(t, (docFreq.get(t) ?? 0) + 1);

  return docs.map((d) => {
    const tf = new Map<string, number>();
    for (const t of d) tf.set(t, (tf.get(t) ?? 0) + 1);
    let score = 0;
    for (const t of terms) {
      const f = tf.get(t);
      if (!f) continue;
      const n = docFreq.get(t) ?? 0;
      const idf = Math.log(1 + (docs.length - n + 0.5) / (n + 0.5));
      score += (idf * f * (k1 + 1)) / (f + k1 * (1 - b + (b * d.length) / avgLen));
    }
    return score;
  });
}

/** Dot product. Vectors are normalized to unit length, so this is cosine similarity. */
export function cosine(a: Float32Array, b: Float32Array): number {
  let dot = 0;
  for (let i = 0; i < a.length; i++) dot += a[i] * b[i];
  return dot;
}

export function normalize(v: ArrayLike<number>): Float32Array {
  const out = Float32Array.from(v);
  let norm = 0;
  for (const x of out) norm += x * x;
  norm = Math.sqrt(norm) || 1;
  for (let i = 0; i < out.length; i++) out[i] /= norm;
  return out;
}

const RRF_K = 60;

/** Rank `chunks` for `query`. Falls back to keyword-only when there's no query embedding. */
export function hybridSearch(
  chunks: SearchChunk[],
  query: string,
  queryEmbedding: Float32Array | null,
  k: number,
): SearchResult[] {
  const fused = new Map<SearchChunk, number>();
  const addRanking = (scores: number[]) => {
    const ranked = scores
      .map((score, i) => ({ score, i }))
      .filter((r) => r.score > 0)
      .sort((x, y) => y.score - x.score);
    ranked.forEach((r, rank) => {
      const c = chunks[r.i];
      fused.set(c, (fused.get(c) ?? 0) + 1 / (RRF_K + rank + 1));
    });
  };

  addRanking(bm25Scores(query, chunks));
  if (queryEmbedding) {
    addRanking(chunks.map((c) => (c.embedding ? cosine(queryEmbedding, c.embedding) : 0)));
  }

  return [...fused.entries()]
    .map(([chunk, score]) => ({ chunk, score }))
    .sort((x, y) => y.score - x.score)
    .slice(0, k);
}

export interface RetrieveOptions {
  /** The selected school, if any. */
  school?: string;
  /** True when the school follows the systemwide UC policy. */
  isUC?: boolean;
  /** Passages from the school's own file. */
  schoolK?: number;
  /** Passages from the shared UC policy (UC campuses only). */
  ucK?: number;
  /** Passages from the federal baseline. */
  federalK?: number;
  /** Passages when no school is selected (searched across everything). */
  allK?: number;
}

export const FEDERAL_SOURCE = "title-ix-federal";
export const UC_SOURCE = "uc-systemwide";

/**
 * Top `k` passages from one source. If search finds fewer than `k` (say, a question with no
 * words in common and no embedding), the rest are filled with the source's passages in
 * file order — its overview and office contacts come first — so a school is never
 * answered without its own basics.
 */
function fromSource(
  chunks: SearchChunk[],
  query: string,
  queryEmbedding: Float32Array | null,
  k: number,
): SearchResult[] {
  const found = hybridSearch(chunks, query, queryEmbedding, k);
  const seen = new Set(found.map((r) => r.chunk));
  for (const chunk of chunks) {
    if (found.length >= k) break;
    if (!seen.has(chunk)) found.push({ chunk, score: 0 });
  }
  return found;
}

/**
 * Pick the passages to send with a question. With a school selected, only that school's
 * file (plus the shared UC policy for UC campuses) and the federal baseline are searched,
 * so an answer about UCLA can never be built from Yale's policy. Each part has its own
 * quota so one part can't crowd out another: a UC campus gets its own offices and
 * contacts AND the systemwide rules (process, appeals, amnesty).
 */
export function retrieve(
  chunks: SearchChunk[],
  query: string,
  queryEmbedding: Float32Array | null,
  { school, isUC = false, schoolK, ucK = 3, federalK = 2, allK = 8 }: RetrieveOptions = {},
): SearchResult[] {
  if (!school) {
    // No school picked: the federal baseline is the main answer, so it always gets a share
    // (padded with its overview, which says who Title IX covers), and schools fill the rest.
    const federal = fromSource(chunks.filter((c) => c.source === FEDERAL_SOURCE), query, queryEmbedding, 3);
    const others = chunks.filter((c) => c.source !== FEDERAL_SOURCE);
    return [...federal, ...hybridSearch(others, query, queryEmbedding, allK - federal.length)];
  }
  const bySource = (source: string) => chunks.filter((c) => c.source === source);
  const results = fromSource(bySource(school), query, queryEmbedding, schoolK ?? (isUC ? 3 : 5));
  if (isUC) results.push(...fromSource(bySource(UC_SOURCE), query, queryEmbedding, ucK));
  results.push(...hybridSearch(bySource(FEDERAL_SOURCE), query, queryEmbedding, federalK));
  return results;
}

/** Format retrieved passages for the prompt. */
export function formatSources(results: SearchResult[]): string {
  if (results.length === 0) return "<sources>\n(No matching passages were found.)\n</sources>";
  const body = results
    .map(({ chunk }) => `<source id="${chunk.id}">\n${chunk.text}\n</source>`)
    .join("\n");
  return `<sources>\n${body}\n</sources>`;
}

// ---- Storing embeddings compactly: Float32 bytes as base64 (about 5.5 KB per passage) ----

export function encodeEmbedding(v: Float32Array): string {
  return Buffer.from(v.buffer, v.byteOffset, v.byteLength).toString("base64");
}

export function decodeEmbedding(s: string): Float32Array {
  const bytes = Buffer.from(s, "base64");
  // Copy into a fresh, aligned buffer.
  return new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
}
