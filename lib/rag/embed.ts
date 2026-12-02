// Step 3 of RAG: turn text into embedding vectors, through the Hopscotch gateway.
//
// Cohere's embed-english-v3.0 makes 1024-number vectors. It embeds stored passages and
// questions slightly differently (input_type), which makes questions match passages better.

import { normalize } from "./search.ts";

export const EMBED_MODEL = "cohere/embed-english-v3.0";
const EMBED_URL = "https://api.hopscotchlabs.ai/v1/embeddings";
/** Cohere accepts at most 96 texts per call. */
export const EMBED_BATCH = 96;

export async function embed(
  texts: string[],
  inputType: "search_document" | "search_query",
  apiKey: string,
  signal?: AbortSignal,
): Promise<Float32Array[]> {
  const res = await fetch(EMBED_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model: EMBED_MODEL, input: texts, input_type: inputType }),
    signal,
  });
  if (!res.ok) throw new Error(`embeddings request failed: status ${res.status}`);
  const json = (await res.json()) as { data?: { index: number; embedding: number[] }[] };
  if (!json.data || json.data.length !== texts.length) {
    throw new Error("embeddings response had the wrong number of vectors");
  }
  return [...json.data].sort((a, b) => a.index - b.index).map((d) => normalize(d.embedding));
}
