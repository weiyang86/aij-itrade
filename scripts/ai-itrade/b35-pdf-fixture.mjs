import assert from "node:assert/strict";

export function syntheticTradeTextPdf(lines) {
  assert.ok(lines.length > 0 && lines.length <= 35);
  for (const line of lines) assert.ok(line.length <= 90 && Array.from(line).every(character => character.charCodeAt(0) >= 32 && character.charCodeAt(0) <= 126));
  const escaped = value => value.replace(/[\\()]/g, character => "\\" + character);
  const stream = "BT /F1 9 Tf 72 720 Td 16 TL " + lines.map((line, index) => (index ? "T* " : "") + "(" + escaped(line) + ") Tj").join("\n") + " ET";
  const objects = ["<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>", "<< /Length " + Buffer.byteLength(stream) + " >>\nstream\n" + stream + "\nendstream"];
  let content = "%PDF-1.7\n";
  const offsets = [];
  for (const [index, object] of objects.entries()) {
    offsets.push(Buffer.byteLength(content));
    content += `${index + 1} 0 obj\n${object}\nendobj\n`;
  }
  const crossReference = Buffer.byteLength(content);
  content += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map(offset => `${String(offset).padStart(10, "0")} 00000 n `).join("\n")}\ntrailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${crossReference}\n%%EOF`;
  return Buffer.from(content);
}
