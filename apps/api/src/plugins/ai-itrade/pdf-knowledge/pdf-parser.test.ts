import "reflect-metadata";
import assert from "node:assert/strict";
import { test } from "node:test";
import PDFDocument from "pdfkit";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createRequire } from "node:module";
import childProcess, { type ChildProcessWithoutNullStreams } from "node:child_process";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { transpileModule, ModuleKind, ScriptTarget } from "typescript";
import { PdfKnowledgeParser, PDF_PARSER_VERSION, effectivePdfLimits, PDF_HARD_LIMITS, TRADE_PDF_HARD_LIMITS } from "./pdf-parser";
import { PdfRejection, type PdfRejectionCode } from "./pdf-error";

export async function syntheticPdf(pages: readonly string[], options: PDFKit.PDFDocumentOptions = {}): Promise<Buffer> {
  const pdf = new PDFDocument({ compress: true, ...options }), chunks: Buffer[] = [];
  const done = new Promise<Buffer>((resolve, reject) => {
    pdf.on("data", (chunk: Buffer) => chunks.push(chunk)); pdf.on("end", () => resolve(Buffer.concat(chunks))); pdf.on("error", reject);
  });
  pages.forEach((text, i) => { if (i) pdf.addPage(); if (text) pdf.text(text); }); pdf.end(); return done;
}
const rejects = (code: PdfRejectionCode) => (error: unknown) => error instanceof PdfRejection && error.code === code;
const busy = (error: unknown) => {
  const e = error as { getStatus(): number; getResponse(): { code: string } };
  return e.getStatus() === 429 && e.getResponse().code === "PDF_BUSY";
};
const drain = () => new Promise<void>(resolve => setImmediate(resolve));
function controlledChild(pid: number | undefined = 1000000) {
  // Lifecycle unit double only. Real PDF.js bytes and real OS child reaping are tested below.
  const child = Object.assign(new EventEmitter(), { pid: pid as number | undefined, stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough(),
    kills: [] as string[], kill(signal: string) { child.kills.push(signal); return false; } });
  return child;
}
const successfulOutput = () => JSON.stringify({ ok: true, result: { content: "closed", pages: [{ page: 1, start: 0, end: 6 }], pageCount: 1, parserVersion: PDF_PARSER_VERSION } });
for (const reason of ["timeout", "overflow"] as const) {
  test(`${reason}: kill without close retains both slots, preserves reason and makes cleanup idempotent`, async context => {
    const children: ReturnType<typeof controlledChild>[] = [];
    context.mock.method(childProcess, "spawn", (() => {
      const child = controlledChild(); children.push(child); return child;
    }) as unknown as typeof childProcess.spawn);
    context.mock.timers.enable({ apis: ["setTimeout"] });
    const parser = new PdfKnowledgeParser(), bytes = Buffer.from("%PDF-lifecycle-unit");
    let settled = 0;
    const code = reason === "timeout" ? "PDF_TIMEOUT" : "PDF_RESOURCE_LIMIT";
    const first = assert.rejects(parser.extract(bytes), rejects(code)).then(() => { settled++; });
    const second = assert.rejects(parser.extract(bytes), rejects(code)).then(() => { settled++; });
    // Exercise an uncertain kill that throws as well as one returning false.
    children[1].kill = signal => { children[1].kills.push(signal); throw new Error("kill status unknown"); };
    try {
      if (reason === "timeout") context.mock.timers.tick(10000);
      else children.forEach(child => child.stdout.emit("data", "x".repeat(512 * 1024 + 1)));
      // A kill error, an exit event, more output or another deadline cannot release
      // a slot or change the first rejection reason while close is unconfirmed.
      children.forEach(child => { child.emit("error", new Error("kill failed")); child.emit("exit", null, "SIGKILL"); child.stdout.emit("data", "ignored"); });
      context.mock.timers.tick(10000); await drain();
      assert.equal(settled, 0);
      assert.deepEqual(children.map(child => child.kills), [["SIGKILL"], ["SIGKILL"]]);
      await assert.rejects(parser.extract(bytes), busy); assert.equal(children.length, 2);
      children[0].emit("close", null, "SIGKILL"); await first;
      assert.equal(settled, 1);
      const replacement = parser.extract(bytes); assert.equal(children.length, 3);
      await assert.rejects(parser.extract(bytes), busy);
      children[1].emit("close", null, "SIGKILL"); await second;
      children[2].stdout.emit("data", successfulOutput()); children[2].emit("close", 0, null);
      assert.equal((await replacement).content, "closed");
      // Duplicate late errors/close must not decrement active a second time.
      children[0].emit("error", new Error("late error")); children[0].emit("close", null, "SIGKILL");
      const next = parser.extract(bytes), last = parser.extract(bytes);
      await assert.rejects(parser.extract(bytes), busy);
      children.slice(3).forEach(child => { child.stdout.emit("data", successfulOutput()); child.emit("close", 0, null); });
      await Promise.all([next, last]);
    } finally { children.forEach(child => child.emit("close", null, "SIGKILL")); }
    await Promise.all([first, second]);
  });
}
test("only a confirmed spawn failure releases without close; a running error retains its slot", async context => {
  const failedSpawn = controlledChild(); failedSpawn.pid = undefined;
  const running = controlledChild(), children = [failedSpawn, running];
  context.mock.method(childProcess, "spawn", (() => {
    const child = children.shift() ?? controlledChild(); return child;
  }) as unknown as typeof childProcess.spawn);
  const parser = new PdfKnowledgeParser(), bytes = Buffer.from("%PDF-lifecycle-unit");
  const unavailable = (error: unknown) => (error as { getStatus(): number }).getStatus() === 503;
  const failed = assert.rejects(parser.extract(bytes), unavailable), stopped = assert.rejects(parser.extract(bytes), unavailable);
  await assert.rejects(parser.extract(bytes), busy);
  failedSpawn.emit("error", new Error("spawn ENOENT")); await failed;
  running.emit("spawn"); running.pid = undefined; // The remembered spawn event still proves it may be live.
  running.emit("error", new Error("running child error")); await drain();
  assert.deepEqual(running.kills, ["SIGKILL"]);
  const replacement = controlledChild(); children.push(replacement);
  const replacing = parser.extract(bytes);
  await assert.rejects(parser.extract(bytes), busy);
  running.emit("close", null, "SIGKILL"); await stopped;
  replacement.stdout.emit("data", successfulOutput()); replacement.emit("close", 0, null); await replacing;
});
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
/** No embedded font or ToUnicode: decoding needs BOTH bundled encoding and UCS2 CMaps. */
function cjkPdf(pages = ["合同金额一百元", "发票第二页"], encoding = "UniGB-UCS2-H"): Buffer {
  const objects = ["<< /Type /Catalog /Pages 2 0 R >>", "",
    `<< /Type /Font /Subtype /Type0 /BaseFont /STSong-Light /Encoding /${encoding} /DescendantFonts [4 0 R] >>`,
    "<< /Type /Font /Subtype /CIDFontType0 /BaseFont /STSong-Light /CIDSystemInfo << /Registry (Adobe) /Ordering (GB1) /Supplement 4 >> /FontDescriptor 5 0 R /DW 1000 >>",
    "<< /Type /FontDescriptor /FontName /STSong-Light /Flags 6 /FontBBox [0 -200 1000 900] /ItalicAngle 0 /Ascent 900 /Descent -200 /CapHeight 700 /StemV 80 >>"];
  const kids: string[] = [];
  for (const text of pages) {
    const page = objects.length + 1, stream = `BT /F1 0.001 Tf 72 720 Td <${Array.from(text, c => c.charCodeAt(0).toString(16).padStart(4, "0")).join("")}> Tj ET`;
    kids.push(`${page} 0 R`);
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${page + 1} 0 R >>`,
      `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`);
  }
  objects[1] = `<< /Type /Pages /Kids [${kids.join(" ")}] /Count ${pages.length} >>`;
  let raw = "%PDF-1.7\n"; const offsets: number[] = [];
  objects.forEach((object, i) => { offsets.push(Buffer.byteLength(raw)); raw += `${i + 1} 0 obj\n${object}\nendobj\n`; });
  const xref = Buffer.byteLength(raw);
  raw += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map(n => `${String(n).padStart(10, "0")} 00000 n `).join("\n")}\ntrailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(raw);
}
test("real CJK without ToUnicode resolves packed local Adobe CMaps and exact page ranges", async () => {
  const pages = ["合同金额一百元", "发票第二页"], result = await new PdfKnowledgeParser().extractTrade(cjkPdf(pages));
  assert.equal(result.content, pages.join("\n\n"));
  assert.deepEqual(result.pages.map(range => result.content.slice(range.start, range.end)), pages);
  assert.equal(result.parserVersion, PDF_PARSER_VERSION);
});
test("local CJK CMaps preserve all text at the trade UTF16/UTF8 maximum and refuse one extra character", async () => {
  const parser = new PdfKnowledgeParser(), text = "合同金额一百元".repeat(8571) + "合同金";
  assert.equal(text.length, 60000); assert.equal(Buffer.byteLength(text), 180000);
  const result = await parser.extractTrade(cjkPdf([text]));
  assert.equal(result.content.length, 60000); assert.ok(result.content === text, "all CJK source must survive extraction");
  assert.deepEqual(result.pages, [{ page: 1, start: 0, end: 60000 }]);
  await assert.rejects(parser.extractTrade(cjkPdf([text + "元"])), rejects("PDF_CHARACTER_LIMIT"));
});
test("bundled CJK extraction rejects over-limit or unrecognized CMaps without truncated output or external fallback", async () => {
  const parser = new PdfKnowledgeParser(), bytes = cjkPdf();
  await assert.rejects(parser.extractTrade(bytes, { maxCharacters: 5 }), rejects("PDF_CHARACTER_LIMIT"));
  await assert.rejects(parser.extractTrade(bytes, { maxContentBytes: 10 }), rejects("PDF_CONTENT_BYTES_LIMIT"));
  await assert.rejects(parser.extractTrade(cjkPdf(["合"], "Uninstalled-CMap")), rejects("PDF_NO_TEXT"));
  await assert.rejects(parser.extractTrade(cjkPdf(Array.from({ length: 21 }, () => "合"))), rejects("PDF_PAGE_LIMIT"));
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
test("trade profile extracts long Unicode without changing knowledge limits or page offsets", async () => {
  const parser = new PdfKnowledgeParser();
  const bytes = unicodePdf("414243".repeat(9000), 0.01);
  await assert.rejects(parser.extract(bytes), rejects("PDF_CONTENT_BYTES_LIMIT"));
  const extraction = await parser.extractTrade(bytes);
  assert.ok(extraction.content.length > 30000);
  assert.ok(Buffer.byteLength(extraction.content, "utf8") > 65536);
  assert.equal(extraction.content, "合🚀同".repeat(9000) + "\n\n页二");
  assert.deepEqual(extraction.pages.map(range => extraction.content.slice(range.start, range.end)), ["合🚀同".repeat(9000), "页二"]);
  assert.deepEqual(effectivePdfLimits({ maxCharacters: 999999, maxContentBytes: 999999 }, "trade"), TRADE_PDF_HARD_LIMITS);
  assert.deepEqual(effectivePdfLimits({ maxCharacters: 999999, maxContentBytes: 999999 }), PDF_HARD_LIMITS);
  await assert.rejects(parser.extractTrade(bytes, { maxContentBytes: 65536 }), rejects("PDF_CONTENT_BYTES_LIMIT"));
  await assert.rejects(parser.extractTrade(unicodePdf("414243".repeat(15000), 0.01)), rejects("PDF_CHARACTER_LIMIT"));
});
test("compiled CommonJS adapter resolves pinned PDF.js, local fonts and CMaps without copied mjs assets", async () => {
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
    assert.equal((await new CompiledParser().extractTrade(cjkPdf())).content, "合同金额一百元\n\n发票第二页");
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
  const realSpawn = childProcess.spawn, children: { child: ChildProcessWithoutNullStreams; closed: boolean }[] = [];
  context.mock.method(childProcess, "spawn", ((...args: Parameters<typeof childProcess.spawn>) => {
    const child = Reflect.apply(realSpawn, childProcess, args) as ChildProcessWithoutNullStreams;
    const tracked = { child, closed: false }; children.push(tracked);
    child.once("close", () => { tracked.closed = true; }); return child;
  }) as typeof childProcess.spawn);
  context.mock.timers.enable({ apis: ["setTimeout"] });
  const first = parser.extract(bytes), second = parser.extract(bytes);
  await assert.rejects(parser.extract(bytes), busy);
  const results = Promise.all([assert.rejects(first, rejects("PDF_TIMEOUT")), assert.rejects(second, rejects("PDF_TIMEOUT"))]);
  context.mock.timers.tick(10000); await results;
  for (const tracked of children) {
    assert.ok(tracked.child.pid); assert.equal(tracked.child.killed, true);
    assert.equal(tracked.closed, true); assert.equal(tracked.child.signalCode, "SIGKILL");
  }
  context.mock.timers.reset();
  assert.equal((await parser.extract(bytes)).content, "Timeout test");
});
