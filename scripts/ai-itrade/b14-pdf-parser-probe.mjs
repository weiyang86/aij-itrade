// Pure synthetic bytes: no filesystem storage, DB, model or network document URL.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
const api = createRequire(new URL('../../apps/api/package.json', import.meta.url));
const PDFDocument = api('pdfkit');
const { getDocument } = await import(pathToFileURL(api.resolve('pdfjs-dist/legacy/build/pdf.mjs')).href);
const doc = new PDFDocument(), parts = [];
doc.on('data', value => parts.push(value));
const completed = new Promise((resolve, reject) => { doc.on('end', resolve); doc.on('error', reject); });
doc.text('Synthetic contract. Solar battery warranty lasts ten years.');
doc.addPage().text('Synthetic invoice. Total USD 120.'); doc.end();
await completed;
const task = getDocument({ data: new Uint8Array(Buffer.concat(parts)), isEvalSupported: false,
  useSystemFonts: false, disableFontFace: true, useWorkerFetch: false });
let pages, text = '';
try {
  const pdf = await task.promise; pages = pdf.numPages; assert.equal(pages, 2);
  for (let page = 1; page <= pages; page++) {
    const source = await pdf.getPage(page), content = await source.getTextContent();
    text += content.items.map(item => item.str ?? '').join(' ') + '\n';
  }
  assert.match(text, /Solar battery warranty lasts ten years/); assert.match(text, /Total USD 120/);
} finally { await task.destroy(); }
console.log(JSON.stringify({ status: 'PASS', parser: 'pdfjs-dist@6.5.438', pages, characters: text.length,
  originalSyntheticBytes: true, networkSource: false, loadingTaskDestroyed: true, inferenceRequests: 0 }));
