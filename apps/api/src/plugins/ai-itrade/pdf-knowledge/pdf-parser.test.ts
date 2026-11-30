import "reflect-metadata";
import assert from "node:assert/strict";
import { test } from "node:test";
import PDFDocument from "pdfkit";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createRequire } from "node:module";
import { transpileModule, ModuleKind, ScriptTarget } from "typescript";
import { PdfKnowledgeParser, PDF_PARSER_VERSION, effectivePdfLimits, PDF_HARD_LIMITS } from "./pdf-parser";
import { PdfRejection, type PdfRejectionCode } from "./pdf-error";

export async function syntheticPdf(pages: readonly string[], options: PDFKit.PDFDocumentOptions = {}): Promise<Buffer> {
  const pdf = new PDFDocument({ compress: true, ...options }), chunks: Buffer[] = [];
  const done = new Promise<Buffer>((resolve, reject) => {
    pdf.on("data", (chunk: Buffer) => chunks.push(chunk)); pdf.on("end", () => resolve(Buffer.concat(chunks))); pdf.on("error", reject);
  });
  pages.forEach((text, i) => { if (i) pdf.addPage(); if (text) pdf.text(text); }); pdf.end(); return done;
}
const rejects = (code: PdfRejectionCode) => (error: unknown) => error instanceof PdfRejection && error.code === code;
test("real PDF.js extracts generated contract, bill and invoice bytes with exact page ranges", async () => {
  const parser = new PdfKnowledgeParser();
  for (const [kind, pages] of [
    ["contract", ["Contract 2026. Warranty: ten years.", "Terms: buyer confirms delivery."]],
    ["bill", ["Bill of lading. Shipper: Synthetic A.", "Port: Shanghai. Weight: 120 kg."]],
    ["invoice", ["Invoice INV-001. Total USD 120.", "Tax: USD 12. Amount due: USD 132."]],
  ] as const) {
    const result = await parser.extract(await syntheticPdf(pages));
    assert.equal(result.parserVersion, PDF_PARSER_VERSION, kind); assert.equal(result.pageCount, 2);
    assert.equal(result.content, pages.join("\n\n"));
    for (const range of result.pages) assert.equal(result.content.slice(range.start, range.end), pages[range.page - 1]);
    assert.equal(result.content, result.content.trim());
  }
});
test("leading, interior and trailing empty pages remain aligned after final owner trim", async () => {
  const result = await new PdfKnowledgeParser().extract(await syntheticPdf(["", "First retained text.", "", "Last retained text.", ""]));
  assert.equal(result.pageCount, 5); assert.equal(result.content, "First retained text.\n\n\n\nLast retained text.");
  assert.deepEqual(result.pages.map(p => result.content.slice(p.start, p.end)), ["", "First retained text.", "", "Last retained text.", ""]);
  assert.equal(result.pages[0].start, 0); assert.equal(result.pages[4].end, result.content.length);
});
test("real Unicode CMap PDF preserves surrogate pairs and UTF-16 offsets", async () => {
  const result = await new PdfKnowledgeParser().extract(unicodePdf());
  assert.equal(result.content, "合🚀同\n\n页二");
  assert.deepEqual(result.pages, [{ page: 1, start: 0, end: 4 }, { page: 2, start: 6, end: 8 }]);
  await assert.rejects(new PdfKnowledgeParser().extract(unicodePdf(), { maxContentBytes: 10 }), rejects("PDF_CONTENT_BYTES_LIMIT"));
});
function unicodePdf(firstPageHex = "414243", fontSize = 12): Buffer {
  const stream = (s: string) => `<< /Length ${Buffer.byteLength(s)} >>\nstream\n${s}\nendstream`;
  const cmap = "/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def /CMapName /Synthetic def /CMapType 2 def 1 begincodespacerange <00> <FF> endcodespacerange 5 beginbfchar <41> <5408> <42> <D83DDE80> <43> <540C> <44> <9875> <45> <4E8C> endbfchar endcmap CMapName currentdict /CMap defineresource pop end end";
  const objects = ["<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [3 0 R 6 0 R] /Count 2 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /ToUnicode 8 0 R >>", stream(`BT /F1 ${fontSize} Tf 72 720 Td <${firstPageHex}> Tj ET`),
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 7 0 R >>",
    stream("BT /F1 12 Tf 72 720 Td <4445> Tj ET"), stream(cmap)];
  let raw = "%PDF-1.7\n"; const offsets = [0];
  objects.forEach((object, i) => { offsets.push(Buffer.byteLength(raw)); raw += `${i + 1} 0 obj\n${object}\nendobj\n`; });
  const xref = Buffer.byteLength(raw);
  raw += `xref\n0 9\n0000000000 65535 f \n${offsets.slice(1).map(n => `${String(n).padStart(10, "0")} 00000 n `).join("\n")}\ntrailer\n<< /Size 9 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(raw);
}
test("actual 50000 UTF-16 / 64KiB UTF-8 hard limits refuse large Unicode byte streams", async () => {
  const parser = new PdfKnowledgeParser();
  assert.deepEqual(effectivePdfLimits({ maxPages: 99, maxCharacters: 999999, maxContentBytes: 999999, maxBytes: 99999999 }), PDF_HARD_LIMITS);
  await assert.rejects(parser.extract(unicodePdf("414243".repeat(13000), 0.01)), rejects("PDF_CHARACTER_LIMIT"));
  await assert.rejects(parser.extract(unicodePdf("414243".repeat(6600), 0.01)), rejects("PDF_CONTENT_BYTES_LIMIT"));
});
test("compiled CommonJS adapter resolves pinned PDF.js and fonts without copied mjs assets", async () => {
  // Compile only this adapter into this worktree's OWN node_modules, then remove its temp output.
  // This exercises emitted-code resolution, not only ts-node's source layout.
  const directory = mkdtempSync(join(dirname(dirname(require.resolve("pdfjs-dist/package.json"))), ".b14-compiled-"));
  try {
    for (const name of ["pdf-parser", "pdf-error"]) {
      const compiled = transpileModule(readFileSync(join(__dirname, `${name}.ts`), "utf8"), { compilerOptions: {
        module: ModuleKind.CommonJS, target: ScriptTarget.ES2022, experimentalDecorators: true, emitDecoratorMetadata: true,
      } });
      writeFileSync(join(directory, `${name}.js`), compiled.outputText);
    }
    const { PdfKnowledgeParser: CompiledParser } = createRequire(__filename)(join(directory, "pdf-parser.js")) as { PdfKnowledgeParser: typeof PdfKnowledgeParser };
    assert.equal((await new CompiledParser().extract(await syntheticPdf(["Compiled API parser."]))).content, "Compiled API parser.");
  } finally { rmSync(directory, { recursive: true, force: true }); }
});
test("damaged, encrypted and no-text/scanned-equivalent PDFs reject explicitly", async () => {
  const parser = new PdfKnowledgeParser();
  await assert.rejects(parser.extract(Buffer.from("%PDF-1.7\nnot a valid PDF")), rejects("PDF_DAMAGED"));
  await assert.rejects(parser.extract(await syntheticPdf(["secret invoice"], { userPassword: "secret", ownerPassword: "owner" })), rejects("PDF_ENCRYPTED"));
  await assert.rejects(parser.extract(await syntheticPdf(["owner-only encrypted invoice"], { ownerPassword: "owner" })), rejects("PDF_ENCRYPTED"));
  await assert.rejects(parser.extract(await syntheticPdf([""])), rejects("PDF_NO_TEXT"));
});
test("real bytes enforce original lower bounds and module hard bounds", async () => {
  const parser = new PdfKnowledgeParser(), bytes = await syntheticPdf(["Twelve chars."]);
  await assert.rejects(parser.extract(bytes, { maxBytes: 20 }), rejects("PDF_BYTES_LIMIT"));
  await assert.rejects(parser.extract(Buffer.alloc(5 * 1024 * 1024 + 1)), rejects("PDF_BYTES_LIMIT"));
  await assert.rejects(parser.extract(await syntheticPdf(Array.from({ length: 21 }, () => "Page"))), rejects("PDF_PAGE_LIMIT"));
  await assert.rejects(parser.extract(bytes, { maxCharacters: 5 }), rejects("PDF_CHARACTER_LIMIT"));
  await assert.rejects(parser.extract(await syntheticPdf(["Café Café Café"]), { maxContentBytes: 10 }), rejects("PDF_CONTENT_BYTES_LIMIT"));
});
test("10 second deadline kills real child, releases slot; module concurrency is bounded", async context => {
  const parser = new PdfKnowledgeParser(), bytes = await syntheticPdf(["Timeout test"]);
  context.mock.timers.enable({ apis: ["setTimeout"] });
  const first = parser.extract(bytes), second = parser.extract(bytes);
  await assert.rejects(parser.extract(bytes), error => (error as { getStatus(): number }).getStatus() === 429);
  const results = Promise.all([assert.rejects(first, rejects("PDF_TIMEOUT")), assert.rejects(second, rejects("PDF_TIMEOUT"))]);
  context.mock.timers.tick(10000); await results;
  context.mock.timers.reset();
  assert.equal((await parser.extract(bytes)).content, "Timeout test");
});
