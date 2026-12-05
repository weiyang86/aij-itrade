import assert from "node:assert/strict";

/** Actual Type0/CID PDF without ToUnicode: installed Adobe CMaps must decode its Chinese text. */
export function b36CjkPdf(pages) {
  assert.ok(pages.length > 0 && pages.length <= 20);
  assert.ok(pages.every(text => typeof text === "string" && text.length > 0 && text.length <= 36 && /^[\u3400-\u9fff]+$/.test(text)));
  const objects = ["<< /Type /Catalog /Pages 2 0 R >>", "",
    "<< /Type /Font /Subtype /Type0 /BaseFont /STSong-Light /Encoding /UniGB-UCS2-H /DescendantFonts [4 0 R] >>",
    "<< /Type /Font /Subtype /CIDFontType0 /BaseFont /STSong-Light /CIDSystemInfo << /Registry (Adobe) /Ordering (GB1) /Supplement 4 >> /FontDescriptor 5 0 R /DW 1000 >>",
    "<< /Type /FontDescriptor /FontName /STSong-Light /Flags 6 /FontBBox [0 -200 1000 900] /ItalicAngle 0 /Ascent 900 /Descent -200 /CapHeight 700 /StemV 80 >>"];
  const kids = [];
  for (const text of pages) {
    const page = objects.length + 1, stream = "BT /F1 12 Tf 72 720 Td <" + Array.from(text, c => c.charCodeAt(0).toString(16).padStart(4, "0")).join("") + "> Tj ET";
    kids.push(page + " 0 R");
    objects.push("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents " + (page + 1) + " 0 R >>",
      "<< /Length " + Buffer.byteLength(stream) + " >>\nstream\n" + stream + "\nendstream");
  }
  objects[1] = "<< /Type /Pages /Kids [" + kids.join(" ") + "] /Count " + pages.length + " >>";
  let raw = "%PDF-1.7\n";
  const offsets = [];
  for (const [index, object] of objects.entries()) { offsets.push(Buffer.byteLength(raw)); raw += `${index + 1} 0 obj\n${object}\nendobj\n`; }
  const xref = Buffer.byteLength(raw);
  raw += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map(value => String(value).padStart(10, "0") + " 00000 n ").join("\n")}\ntrailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(raw);
}
