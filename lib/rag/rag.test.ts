import { test } from "node:test";
import assert from "node:assert/strict";
import { chunkMarkdown } from "./chunk.ts";
import {
  bm25Scores,
  decodeEmbedding,
  encodeEmbedding,
  formatSources,
  hybridSearch,
  normalize,
  retrieve,
  type SearchChunk,
} from "./search.ts";

const DOC = `# Test University — Title IX

**Status:** AUTO-COLLECTED

## Title IX office
- Phone: (555) 010-1234
- Email: titleix@test.edu

## Confidential support
- CARE advocates are confidential and do not file a report.
`;

test("chunks split at ## headings and carry title + heading", () => {
  const chunks = chunkMarkdown("test", DOC);
  assert.deepEqual(
    chunks.map((c) => c.heading),
    ["Overview", "Title IX office", "Confidential support"],
  );
  assert.equal(chunks[1].id, "test-2");
  assert.ok(chunks[1].text.startsWith("Test University — Title IX — Title IX office\n"));
  assert.match(chunks[1].text, /\(555\) 010-1234/);
});

test("long sections are packed into pieces without splitting a bullet", () => {
  const bullets = Array.from({ length: 30 }, (_, i) => `- item ${i} ${"word ".repeat(20)}`).join("\n");
  const chunks = chunkMarkdown("long", `# T\n\n## Big\n${bullets}\n`, 100);
  assert.ok(chunks.length > 3);
  for (const c of chunks) {
    // every "- item N" line is intact, together with its words
    for (const line of c.text.split("\n").slice(1)) assert.match(line, /^- item \d+( word){20}$/);
  }
});

test("HTML comments are dropped", () => {
  const chunks = chunkMarkdown("c", "# T\n<!-- secret note -->\n## A\ntext\n");
  assert.ok(chunks.every((c) => !c.text.includes("secret")));
});

function fake(id: string, source: string, text: string, vec: number[] | null = null): SearchChunk {
  return { id, source, title: source, heading: "h", text, embedding: vec ? normalize(vec) : null };
}

test("BM25 ranks the passage that shares rare words highest", () => {
  const chunks = [
    fake("a", "x", "Title IX office phone and email"),
    fake("b", "x", "No-contact orders can be one-way or mutual"),
    fake("c", "x", "Title IX office hours"),
  ];
  const scores = bm25Scores("can I get a no-contact order?", chunks);
  assert.ok(scores[1] > scores[0] && scores[1] > scores[2]);
});

test("hybrid search uses meaning when no words overlap", () => {
  const chunks = [
    fake("kw", "x", "office hours", [0, 1]),
    fake("meaning", "x", "advocates", [1, 0]),
  ];
  const results = hybridSearch(chunks, "someone private to talk to", normalize([1, 0.1]), 2);
  assert.equal(results[0].chunk.id, "meaning");
});

test("hybrid search falls back to keywords without a query embedding", () => {
  const chunks = [fake("a", "x", "amnesty for alcohol use"), fake("b", "x", "appeals")];
  const results = hybridSearch(chunks, "amnesty", null, 2);
  assert.equal(results.length, 1);
  assert.equal(results[0].chunk.id, "a");
});

test("retrieve stays inside the selected school (+ UC systemwide + federal)", () => {
  const chunks = [
    fake("ucla-1", "ucla", "UCLA Title IX office"),
    fake("uc-1", "uc-systemwide", "UC Title IX process and office"),
    fake("yale-1", "yale", "Yale Title IX office"),
    fake("fed-1", "title-ix-federal", "Federal Title IX office rules"),
  ];
  const ids = retrieve(chunks, "Title IX office", null, { school: "ucla", isUC: true }).map(
    (r) => r.chunk.id,
  );
  assert.ok(ids.includes("ucla-1") && ids.includes("uc-1") && ids.includes("fed-1"));
  assert.ok(!ids.includes("yale-1"));

  const yaleIds = retrieve(chunks, "Title IX office", null, { school: "yale" }).map((r) => r.chunk.id);
  assert.ok(!yaleIds.includes("uc-1") && !yaleIds.includes("ucla-1"));
});

test("embeddings survive the base64 round trip", () => {
  const v = normalize([0.1, -0.2, 0.3]);
  assert.deepEqual([...decodeEmbedding(encodeEmbedding(v))], [...v]);
});

test("formatSources wraps passages with their ids", () => {
  const out = formatSources([{ chunk: fake("ucla-2", "ucla", "text here"), score: 1 }]);
  assert.match(out, /<source id="ucla-2">\ntext here\n<\/source>/);
  assert.match(formatSources([]), /No matching passages/);
});

test("UC campuses get their own passages and the shared UC policy, each with a quota", () => {
  const chunks = [
    ...Array.from({ length: 6 }, (_, i) => fake(`ucla-${i + 1}`, "ucla", `UCLA office appeals ${i}`)),
    fake("uc-1", "uc-systemwide", "UC process"),
    fake("uc-2", "uc-systemwide", "UC appeals of discipline"),
    fake("fed-1", "title-ix-federal", "Federal appeals"),
  ];
  const ids = retrieve(chunks, "appeals", null, { school: "ucla", isUC: true }).map((r) => r.chunk.id);
  assert.equal(ids.filter((id) => id.startsWith("ucla-")).length, 3);
  assert.ok(ids.includes("uc-2"), "the UC appeals passage isn't crowded out by campus passages");
});

test("a school is padded with its own core passages when search finds too few", () => {
  const chunks = [
    fake("penn-1", "penn", "Overview"),
    fake("penn-2", "penn", "Title IX office contacts"),
    fake("fed-1", "title-ix-federal", "press charges police"),
  ];
  const ids = retrieve(chunks, "press charges", null, { school: "penn" }).map((r) => r.chunk.id);
  assert.ok(ids.includes("penn-1") && ids.includes("penn-2"));
});
