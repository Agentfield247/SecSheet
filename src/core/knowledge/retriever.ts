import { promises as fs } from "node:fs";
import path from "node:path";
import type { Chunk, ScoredChunk } from "../types.ts";

/**
 * Hybrid local retrieval: BM25 keyword scoring blended with TF-IDF cosine.
 * Runs 100% offline with no API key and no model download.
 *
 * Optional embeddings: implement `EmbeddingProvider` (e.g. a local
 * @xenova/transformers model) and pass it to `Retriever` — its cosine scores
 * are blended in when present. The default path needs nothing extra.
 */
export interface EmbeddingProvider {
  embed(texts: string[]): Promise<number[][]>;
}

const STOP = new Set(
  "a an the and or of to in for on with is are do does did you your yours we our it its this that these those be been being have has had will would can could should may might must at by from as if then than so such into about over under between per via what when where which who whom how why all any each other more most own same too very just not no yes n/a please describe explain provide list state confirm".split(" "),
);

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .map((t) => t.replace(/^-+|-+$/g, ""))
    .filter((t) => t.length > 2 && !STOP.has(t))
    .map(stem);
}

const IRREGULAR: Record<string, string> = {
  sold: "sell", sells: "sell", used: "use", using: "use", stored: "store",
  storing: "store", trained: "train", training: "train", shared: "share",
  operated: "operate", operating: "operate", deleted: "delete", deleting: "delete",
};

function stem(t: string): string {
  if (IRREGULAR[t]) return IRREGULAR[t];
  return t
    .replace(/(ing|edly|edly|ed|es|s)$/, (m, _g, offset, whole) =>
      whole.length - m.length >= 3 ? "" : m,
    )
    .replace(/isation$/, "ization")
    .replace(/ise$/, "ize");
}

export class Retriever {
  private chunks: Chunk[];
  private df = new Map<string, number>();
  private tf: Map<string, number>[] = [];
  private docLen: number[] = [];
  private avgLen = 1;
  private embeddings?: number[][];
  private embedder?: EmbeddingProvider;

  constructor(chunks: Chunk[], embedder?: EmbeddingProvider) {
    this.chunks = chunks;
    this.embedder = embedder;
    let total = 0;
    for (const c of chunks) {
      const terms = tokenize(`${c.section ?? ""} ${c.text}`);
      const counts = new Map<string, number>();
      for (const t of terms) counts.set(t, (counts.get(t) ?? 0) + 1);
      this.tf.push(counts);
      this.docLen.push(terms.length || 1);
      total += terms.length;
      for (const t of counts.keys()) this.df.set(t, (this.df.get(t) ?? 0) + 1);
    }
    this.avgLen = chunks.length ? total / chunks.length : 1;
  }

  get size(): number {
    return this.chunks.length;
  }

  private idf(term: string): number {
    const n = this.chunks.length;
    const df = this.df.get(term) ?? 0;
    return Math.log(1 + (n - df + 0.5) / (df + 0.5));
  }

  async search(query: string, topK = 5): Promise<ScoredChunk[]> {
    const qTerms = [...new Set(tokenize(query))];
    if (!qTerms.length || !this.chunks.length) return [];
    const k1 = 1.5;
    const b = 0.75;
    const scored = this.chunks.map((chunk, i) => {
      let bm25 = 0;
      let dot = 0;
      let qNorm = 0;
      let dNorm = 0;
      let present = 0;
      const counts = this.tf[i];
      for (const t of qTerms) {
        const f = counts.get(t) ?? 0;
        const idf = this.idf(t);
        if (f > 0) {
          present++;
          bm25 += idf * ((f * (k1 + 1)) / (f + k1 * (1 - b + (b * this.docLen[i]) / this.avgLen)));
        }
        const qw = idf;
        const dw = f > 0 ? (1 + Math.log(f)) * idf : 0;
        dot += qw * dw;
        qNorm += qw * qw;
      }
      for (const [t, f] of counts) {
        const dw = (1 + Math.log(f)) * this.idf(t);
        dNorm += dw * dw;
      }
      const cosine = qNorm && dNorm ? dot / (Math.sqrt(qNorm) * Math.sqrt(dNorm)) : 0;
      // BM25 is unbounded; squash it so the blend is stable across corpora.
      const bm25Norm = bm25 / (bm25 + 6);
      return {
        ...chunk,
        score: 0.65 * bm25Norm + 0.35 * cosine,
        overlap: present / qTerms.length,
      } satisfies ScoredChunk;
    });

    if (this.embedder) {
      try {
        if (!this.embeddings) {
          this.embeddings = await this.embedder.embed(
            this.chunks.map((c) => `${c.section ?? ""} ${c.text}`),
          );
        }
        const [q] = await this.embedder.embed([query]);
        scored.forEach((s, i) => {
          const v = this.embeddings![i];
          let dot = 0, qn = 0, vn = 0;
          for (let j = 0; j < q.length; j++) {
            dot += q[j] * v[j]; qn += q[j] * q[j]; vn += v[j] * v[j];
          }
          const cos = qn && vn ? dot / (Math.sqrt(qn) * Math.sqrt(vn)) : 0;
          s.score = 0.7 * s.score + 0.3 * Math.max(0, cos);
        });
      } catch {
        // Embeddings are an enhancement only; keyword retrieval still stands.
      }
    }

    return scored
      .filter((s) => s.score > 0)
      .sort((a, b2) => b2.score - a.score)
      .slice(0, topK);
  }
}

export interface IndexFile {
  version: 1;
  createdAt: string;
  sources: string[];
  chunks: Chunk[];
}

export async function saveIndex(dir: string, chunks: Chunk[]): Promise<string> {
  await fs.mkdir(dir, { recursive: true });
  const file = path.join(dir, "index.json");
  const data: IndexFile = {
    version: 1,
    createdAt: new Date().toISOString(),
    sources: [...new Set(chunks.map((c) => c.source))],
    chunks,
  };
  await fs.writeFile(file, JSON.stringify(data, null, 2));
  return file;
}

export async function loadIndex(dir: string): Promise<Chunk[] | null> {
  try {
    const raw = await fs.readFile(path.join(dir, "index.json"), "utf8");
    const data = JSON.parse(raw) as IndexFile;
    return Array.isArray(data.chunks) ? data.chunks : null;
  } catch {
    return null;
  }
}
