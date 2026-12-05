import { Injectable, ServiceUnavailableException, HttpException } from "@nestjs/common";
import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { PdfRejection, PDF_REJECTION_CODES, type PdfRejectionCode } from "./pdf-error";
import type { PdfExtraction, PdfLimits } from "./types";

export const PDF_PARSER_VERSION = "pdfjs-dist@6.5.438";
export const PDF_HARD_LIMITS: PdfLimits = Object.freeze({ maxBytes: 5 * 1024 * 1024, maxPages: 20, maxCharacters: 50000, maxContentBytes: 64 * 1024 });
export const TRADE_PDF_HARD_LIMITS: PdfLimits = Object.freeze({ maxBytes: 5 * 1024 * 1024, maxPages: 20, maxCharacters: 60000, maxContentBytes: 180000 });
export function effectivePdfLimits(owner: Partial<PdfLimits> = {}, profile: "knowledge" | "trade" = "knowledge"): PdfLimits {
  if (profile !== "knowledge" && profile !== "trade") throw new ServiceUnavailableException("Invalid PDF parser profile");
  const maximum = profile === "trade" ? TRADE_PDF_HARD_LIMITS : PDF_HARD_LIMITS;
  return Object.fromEntries(Object.entries(maximum).map(([key, hard]) => {
    const lower = owner[key as keyof PdfLimits];
    if (lower !== undefined && (!Number.isSafeInteger(lower) || lower < 1)) throw new ServiceUnavailableException("Invalid PDF owner limits");
    return [key, Math.min(lower ?? hard, hard)];
  })) as PdfLimits;
}

// Inline ESM survives both ts-node and tsc dist: no copied .mjs assets, shell, inherited
// credentials or network source URL. Only bundled PDF.js/fonts and stdin bytes are used.
const CHILD = String.raw`
import { readFileSync } from 'node:fs';
const [moduleUrl, fonts, cmaps, rawLimits] = process.argv.slice(1);
const limits = JSON.parse(rawLimits);
const fail = code => { throw Object.assign(new Error(code), { pdfCode: code }); };
globalThis.fetch = () => Promise.reject(new Error('External resource access disabled'));
let task;
try {
  const data = new Uint8Array(readFileSync(0));
  if (!data.length || data.length > limits.maxBytes) fail('PDF_BYTES_LIMIT');
  const { getDocument, version } = await import(moduleUrl);
  if (version !== '6.5.438') fail('PDF_RESOURCE_LIMIT');
  task = getDocument({ data, isEvalSupported: false, useWorkerFetch: false,
    disableFontFace: true, useSystemFonts: false, standardFontDataUrl: fonts,
    cMapUrl: cmaps, cMapPacked: true,
    enableXfa: false, stopAtErrors: true, disableAutoFetch: true, disableStream: true, verbosity: 0 });
  const pdf = await task.promise;
  if ((await pdf.getMetadata()).info.EncryptFilterName) fail('PDF_ENCRYPTED');
  if (pdf.numPages > limits.maxPages) fail('PDF_PAGE_LIMIT');
  const parts = []; let extracted = 0;
  for (let n = 1; n <= pdf.numPages; n++) {
    const page = await pdf.getPage(n), text = await page.getTextContent();
    const pieces = [];
    for (const item of text.items) {
      if (!('str' in item)) continue;
      extracted += item.str.length + 1;
      if (extracted > limits.maxCharacters + limits.maxPages * 2) fail('PDF_CHARACTER_LIMIT');
      pieces.push(item.str, item.hasEOL ? '\n' : ' ');
    }
    parts.push(pieces.join('').trim()); page.cleanup();
  }
  const raw = parts.join('\n\n'), content = raw.trim();
  if (!content) fail('PDF_NO_TEXT');
  if (/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(content)) fail('PDF_DAMAGED');
  if (content.length > limits.maxCharacters) fail('PDF_CHARACTER_LIMIT');
  if (Buffer.byteLength(content, 'utf8') > limits.maxContentBytes) fail('PDF_CONTENT_BYTES_LIMIT');
  const removed = raw.length - raw.trimStart().length;
  const clamp = value => Math.max(0, Math.min(content.length, value - removed));
  let offset = 0;
  const pages = parts.map((part, i) => {
    const range = { page: i + 1, start: clamp(offset), end: clamp(offset + part.length) };
    offset += part.length + 2; return range;
  });
  process.stdout.write(JSON.stringify({ ok: true, result: { content, pages, pageCount: pdf.numPages, parserVersion: 'pdfjs-dist@6.5.438' } }));
} catch (error) {
  const code = error.pdfCode || (error.name === 'PasswordException' ? 'PDF_ENCRYPTED' : 'PDF_DAMAGED');
  process.stdout.write(JSON.stringify({ ok: false, code }));
} finally { if (task) await task.destroy(); }
`;

@Injectable()
export class PdfKnowledgeParser {
  private active = 0;
  extract(bytes: Uint8Array, ownerLimits?: Partial<PdfLimits>): Promise<PdfExtraction> {
    return this.extractBounded(bytes, effectivePdfLimits(ownerLimits));
  }
  extractTrade(bytes: Uint8Array, ownerLimits?: Partial<PdfLimits>): Promise<PdfExtraction> {
    return this.extractBounded(bytes, effectivePdfLimits(ownerLimits, "trade"));
  }
  private async extractBounded(bytes: Uint8Array, limits: PdfLimits): Promise<PdfExtraction> {
    if (!bytes.length || bytes.length > limits.maxBytes) throw new PdfRejection("PDF_BYTES_LIMIT");
    if (this.active >= 2) throw new HttpException({ code: "PDF_BUSY", message: "PDF_BUSY" }, 429);
    this.active++;
    try {
      const modulePath = require.resolve("pdfjs-dist/legacy/build/pdf.mjs");
      const resources = dirname(require.resolve("pdfjs-dist/package.json"));
      // v6's NodeBinaryDataFactory reads local paths with fs, while worker fetch
      // remains disabled. Both resources come from the same pinned package.
      const fonts = join(resources, "standard_fonts") + "/", cmaps = join(resources, "cmaps") + "/";
      return await this.run(bytes, [pathToFileURL(modulePath).href, fonts, cmaps, JSON.stringify(limits)]);
    } finally { this.active--; }
  }

  private run(bytes: Uint8Array, args: string[]): Promise<PdfExtraction> {
    return new Promise((resolve, reject) => {
      const child = spawn(process.execPath, ["--max-old-space-size=96", "--input-type=module", "-e", CHILD, ...args],
        { env: {}, stdio: ["pipe", "pipe", "pipe"], shell: false, windowsHide: true });
      let output = "", settled = false, spawned = child.pid !== undefined;
      let failure: unknown;
      const finish = (error?: unknown, result?: PdfExtraction) => {
        if (settled) return;
        settled = true; clearTimeout(timer);
        if (error) reject(error); else resolve(result!);
      };
      const stop = (error: unknown) => {
        if (settled || failure) return;
        failure = error; output = ""; clearTimeout(timer);
        // A kill request (including false/throw/error) is not exit evidence. Keep
        // this promise and its parser slot until close confirms process/stdio cleanup.
        try { child.kill("SIGKILL"); } catch { /* Unknown liveness: still await close. */ }
      };
      const timer = setTimeout(() => stop(new PdfRejection("PDF_TIMEOUT")), 10000);
      child.stdout.setEncoding("utf8");
      child.stdout.on("data", (chunk: string) => {
        if (settled || failure) return;
        output += chunk;
        if (Buffer.byteLength(output) > 512 * 1024) stop(new PdfRejection("PDF_RESOURCE_LIMIT"));
      });
      child.stderr.on("data", () => { /* Consume without retaining diagnostics or document data. */ });
      child.stdin.on("error", () => { /* Close/error handler reports a safe bounded reason. */ });
      child.once("spawn", () => { spawned = true; });
      child.on("error", () => {
        const error = new ServiceUnavailableException("PDF parser unavailable");
        if (!spawned && child.pid === undefined) return finish(failure ?? error); // Confirmed spawn failure: no live child.
        stop(error); // A running child's error can describe kill failure, not exit.
      });
      child.once("close", code => {
        if (settled) return;
        if (failure) return finish(failure);
        if (code !== 0) return finish(new PdfRejection("PDF_RESOURCE_LIMIT"));
        try {
          const parsed = JSON.parse(output) as { ok: boolean; code?: PdfRejectionCode; result?: PdfExtraction };
          if (!parsed.ok) return finish(new PdfRejection(PDF_REJECTION_CODES.includes(parsed.code!) ? parsed.code! : "PDF_DAMAGED"));
          if (!parsed.result || parsed.result.parserVersion !== PDF_PARSER_VERSION) throw new Error("Invalid parser response");
          finish(undefined, parsed.result);
        } catch { finish(new PdfRejection("PDF_DAMAGED")); }
      });
      child.stdin.end(bytes);
    });
  }
}
