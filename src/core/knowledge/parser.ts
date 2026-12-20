import { promises as fs } from "node:fs";
import path from "node:path";
import type { Chunk } from "../types.ts";

/**
 * Multi-format local document parser.
 * - PDF: exact 1-based page numbers via pdfjs-dist; a heading-like first line
 *   of a page (or an all-caps / numbered heading inside it) becomes the section.
 * - Markdown / text: split on headings, keeping the heading as the section.
 * - DOCX: mammoth HTML conversion so real heading styles survive as sections.
 * Nothing leaves the machine.
 */

const MAX_CHUNK = 900;

function splitLong(text: string): string[] {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= MAX_CHUNK) return clean ? [clean] : [];
  const sentences = clean.match(/[^.!?]+[.!?]+["']?\s*/g) ?? [clean];
  const out: string[] = [];
  let cur = "";
  for (const s of sentences) {
    if ((cur + s).length > MAX_CHUNK && cur) {
      out.push(cur.trim());
      cur = s;
    } else cur += s;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

let counter = 0;
function makeChunks(
  source: string,
  blocks: { text: string; page?: number; section?: string }[],
): Chunk[] {
  const chunks: Chunk[] = [];
  for (const b of blocks) {
    for (const text of splitLong(b.text)) {
      chunks.push({
        id: `${source}#${counter++}`,
        source,
        page: b.page,
        section: b.section,
        text,
      });
    }
  }
  return chunks;
}

function looksLikeHeading(line: string): boolean {
  const t = line.trim();
  if (t.length < 4 || t.length > 90) return false;
  if (/^\d+(\.\d+)*[.)]?\s+[A-Z]/.test(t)) return true;
  if (/^[A-Z][A-Z0-9 ,/&()'-]+$/.test(t) && t.split(" ").length >= 2) return true;
  return false;
}

export async function parsePdf(file: string): Promise<Chunk[]> {
  const data = new Uint8Array(await fs.readFile(file));
  // pdfjs-dist ships ESM; the legacy build runs in Node without a DOM.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const pdfjs: any = await import("pdfjs-dist/legacy/build/pdf.mjs" as string);
  const doc = await pdfjs.getDocument({ data, useSystemFonts: true }).promise;
  const blocks: { text: string; page: number; section?: string }[] = [];
  let section: string | undefined;
  const pageLines: string[][] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    // Rebuild lines from positioned text items.
    const lines: string[] = [];
    let line = "";
    let lastY: number | null = null;
    for (const item of content.items) {
      if (!("str" in item)) continue;
      const y = item.transform?.[5] ?? null;
      if (lastY !== null && y !== null && Math.abs(y - lastY) > 2 && line.trim()) {
        lines.push(line.trim());
        line = "";
      }
      line += item.str + " ";
      if (item.hasEOL && line.trim()) {
        lines.push(line.trim());
        line = "";
      }
      lastY = y;
    }
    if (line.trim()) lines.push(line.trim());
    pageLines.push(lines);
  }
  // Drop running headers/footers: lines repeated on most pages, and page numbers.
  const freq = new Map<string, number>();
  for (const lines of pageLines) for (const l of new Set(lines)) freq.set(l, (freq.get(l) ?? 0) + 1);
  const boilerplate = new Set(
    [...freq.entries()].filter(([, n]) => doc.numPages > 2 && n > doc.numPages / 2).map(([l]) => l),
  );
  for (let p = 1; p <= doc.numPages; p++) {
    const lines = pageLines[p - 1].filter(
      (l) => !boilerplate.has(l) && !/^page \d+( of \d+)?$/i.test(l.trim()),
    );
    let buf: string[] = [];
    const flush = () => {
      if (buf.join(" ").trim()) {
        blocks.push({ text: buf.join(" "), page: p, section });
        buf = [];
      }
    };
    for (const l of lines) {
      if (looksLikeHeading(l)) {
        flush();
        section = l.replace(/^\d+(\.\d+)*[.)]?\s+/, "").trim();
      } else buf.push(l);
    }
    flush();
  }
  return makeChunks(path.basename(file), blocks);
}

export function parseMarkdownText(source: string, raw: string): Chunk[] {
  const blocks: { text: string; section?: string }[] = [];
  let section: string | undefined;
  let buf: string[] = [];
  const flush = () => {
    const text = buf.join("\n").replace(/[#>*`]/g, " ").trim();
    if (text) blocks.push({ text, section });
    buf = [];
  };
  for (const line of raw.split(/\r?\n/)) {
    const h = line.match(/^#{1,6}\s+(.*)$/) ?? (looksLikeHeading(line) ? [null, line.trim()] : null);
    if (h) {
      flush();
      section = String(h[1]).trim();
    } else buf.push(line);
  }
  flush();
  return makeChunks(source, blocks);
}

export async function parseDocx(file: string): Promise<Chunk[]> {
  const mammoth = (await import("mammoth")).default;
  const { value: html } = await mammoth.convertToHtml({ path: file });
  const blocks: { text: string; section?: string }[] = [];
  let section: string | undefined;
  const parts = html.split(/(<h[1-6]>.*?<\/h[1-6]>)/g);
  for (const part of parts) {
    const heading = part.match(/^<h[1-6]>(.*?)<\/h[1-6]>$/);
    const text = part
      .replace(/<[^>]+>/g, " ")
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/\s+/g, " ")
      .trim();
    if (heading) section = text;
    else if (text) blocks.push({ text, section });
  }
  return makeChunks(path.basename(file), blocks);
}

export const SUPPORTED = [".pdf", ".md", ".markdown", ".txt", ".docx"];

export async function parseFile(file: string): Promise<Chunk[]> {
  const ext = path.extname(file).toLowerCase();
  if (ext === ".pdf") return parsePdf(file);
  if (ext === ".docx") return parseDocx(file);
  if ([".md", ".markdown", ".txt"].includes(ext)) {
    return parseMarkdownText(path.basename(file), await fs.readFile(file, "utf8"));
  }
  return [];
}

export async function parseDirectory(dir: string): Promise<Chunk[]> {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const chunks: Chunk[] = [];
  for (const e of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) chunks.push(...(await parseDirectory(full)));
    else if (SUPPORTED.includes(path.extname(e.name).toLowerCase())) {
      chunks.push(...(await parseFile(full)));
    }
  }
  return chunks;
}
