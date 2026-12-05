export function syntheticTradePdf(pages) {
  const stream = value => `<< /Length ${Buffer.byteLength(value)} >>\nstream\n${value}\nendstream`;
  const objects = ["<< /Type /Catalog /Pages 2 0 R >>", "", "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /ToUnicode 4 0 R >>",
    stream("/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def /CMapName /B34Synthetic def /CMapType 2 def 1 begincodespacerange <00> <FF> endcodespacerange 3 beginbfchar <41> <5408> <42> <540C> <43> <D83DDE80> endbfchar endcmap CMapName currentdict /CMap defineresource pop end end")];
  const pageIds = [];
  for (const text of pages) {
    const pageId = objects.length + 1;
    pageIds.push(pageId);
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${pageId + 1} 0 R >>`);
    const encoded = Array.from(text).map(character => {
      const glyph = { 合: "41", 同: "42", "🚀": "43" }[character];
      if (!glyph) throw new Error("Unsupported synthetic glyph");
      return glyph;
    }).join("");
    objects.push(stream(`BT /F1 0.001 Tf 72 720 Td <${encoded}> Tj ET`));
  }
  objects[1] = `<< /Type /Pages /Kids [${pageIds.map(identifier => identifier + " 0 R").join(" ")}] /Count ${pages.length} >>`;
  let content = "%PDF-1.7\n";
  const offsets = [0];
  for (const [index, object] of objects.entries()) {
    offsets.push(Buffer.byteLength(content));
    content += `${index + 1} 0 obj\n${object}\nendobj\n`;
  }
  const crossReference = Buffer.byteLength(content);
  content += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.slice(1).map(offset => `${String(offset).padStart(10, "0")} 00000 n `).join("\n")}\ntrailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${crossReference}\n%%EOF`;
  return Buffer.from(content);
}
