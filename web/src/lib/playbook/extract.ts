import "server-only";
import { extractText, getDocumentProxy } from "unpdf";

export const FILE_CHAR_LIMIT = 200_000;
export const MAX_FILE_BYTES = 15 * 1024 * 1024;
const TEXT_EXT = /\.(txt|md|markdown|csv)$/i;

export type ExtractedFile = { text: string; pages: number | null; truncated: boolean; mimeType: string };

/** Turn an uploaded file into text. PDFs keep [page N] markers so citations can name the page. */
export async function extractFile(file: File): Promise<ExtractedFile> {
  if (file.size > MAX_FILE_BYTES) throw new Error("Files can be up to 15 MB.");
  const name = file.name.toLowerCase();

  if (name.endsWith(".pdf") || file.type === "application/pdf") {
    const pdf = await getDocumentProxy(new Uint8Array(await file.arrayBuffer()));
    const { totalPages, text } = await extractText(pdf, { mergePages: false });
    const pages = (Array.isArray(text) ? text : [text]).map((t, i) => `[page ${i + 1}]\n${t.trim()}`);
    const joined = pages.join("\n\n");
    if (joined.replace(/\[page \d+\]/g, "").trim().length < 20) {
      throw new Error("This PDF has no readable text. It may be scanned images.");
    }
    return { text: joined.slice(0, FILE_CHAR_LIMIT), pages: totalPages, truncated: joined.length > FILE_CHAR_LIMIT, mimeType: "application/pdf" };
  }

  if (TEXT_EXT.test(name) || file.type.startsWith("text/")) {
    const text = (await file.text()).trim();
    if (!text) throw new Error("This file is empty.");
    return { text: text.slice(0, FILE_CHAR_LIMIT), pages: null, truncated: text.length > FILE_CHAR_LIMIT, mimeType: file.type || "text/plain" };
  }

  throw new Error("We can read PDF, TXT, MD and CSV files for now.");
}
