// Step 2 of RAG: cut each policy file into small passages ("chunks") the search can rank.
//
// We split at "## " headings so a chunk never mixes two topics, then pack the section's
// paragraphs and bullet points into pieces of about MAX_WORDS. Every chunk's text starts
// with the document title and section heading, so a passage like "Phone: (310) 206-3417"
// still says which school and office it belongs to when it's read on its own.
//
// Kept free of Next/SDK imports so it runs under `node --test` and the build script.

export interface Chunk {
  /** Stable id, e.g. "ucla-3". The model cites these. */
  id: string;
  /** Corpus file id: a School id, "uc-systemwide", or "title-ix-federal". */
  source: string;
  /** The document's "# " title. */
  title: string;
  /** The "## " section heading, or "Overview" for the text before the first heading. */
  heading: string;
  /** Title + heading + passage: what gets embedded, searched, and shown to the model. */
  text: string;
}

export const MAX_WORDS = 300;

const wordCount = (s: string) => s.split(/\s+/).filter(Boolean).length;

/**
 * Split a section body into blocks that must stay whole: a paragraph, or a top-level bullet
 * / numbered item together with its indented continuation lines.
 */
function blocks(body: string): string[] {
  const out: string[] = [];
  let current: string[] = [];
  const flush = () => {
    const text = current.join("\n").trim();
    if (text) out.push(text);
    current = [];
  };
  for (const line of body.split("\n")) {
    if (!line.trim()) {
      flush();
    } else if (/^(- |\* |\d+\. )/.test(line)) {
      // A new top-level list item starts a new block.
      flush();
      current.push(line);
    } else {
      current.push(line);
    }
  }
  flush();
  return out;
}

/** Greedily pack blocks into pieces of at most maxWords (a single oversized block stays whole). */
function pack(parts: string[], maxWords: number): string[] {
  const pieces: string[] = [];
  let current: string[] = [];
  let words = 0;
  for (const part of parts) {
    const n = wordCount(part);
    if (current.length && words + n > maxWords) {
      pieces.push(current.join("\n"));
      current = [];
      words = 0;
    }
    current.push(part);
    words += n;
  }
  if (current.length) pieces.push(current.join("\n"));
  return pieces;
}

export function chunkMarkdown(source: string, markdown: string, maxWords = MAX_WORDS): Chunk[] {
  // Drop HTML comments (authoring notes) before anything else.
  const lines = markdown.replace(/\r\n/g, "\n").replace(/<!--[\s\S]*?-->/g, "").split("\n");
  const title = (lines.find((l) => /^#\s/.test(l)) ?? `# ${source}`).replace(/^#\s+/, "").trim();

  const sections: { heading: string; body: string[] }[] = [{ heading: "Overview", body: [] }];
  for (const line of lines) {
    if (/^#\s/.test(line)) continue;
    const h = line.match(/^##\s+(.*)$/);
    if (h) sections.push({ heading: h[1].trim(), body: [] });
    else sections[sections.length - 1].body.push(line);
  }

  const chunks: Chunk[] = [];
  for (const section of sections) {
    for (const piece of pack(blocks(section.body.join("\n")), maxWords)) {
      chunks.push({
        id: `${source}-${chunks.length + 1}`,
        source,
        title,
        heading: section.heading,
        text: `${title} — ${section.heading}\n${piece}`,
      });
    }
  }
  return chunks;
}
