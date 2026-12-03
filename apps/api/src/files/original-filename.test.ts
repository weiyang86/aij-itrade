import assert from "node:assert/strict";
import { test } from "node:test";
import { decodeMultipartFilename } from "./original-filename";
test("multipart UTF-8 names are decoded before C1 control sanitization", () => {
  for (const name of ["贸易合同（中国）-4月.pdf", "电子发票-上海(1).pdf", "Résumé-越南😀.pdf", "合同-e\u0301.pdf", "invoice.pdf"]) {
    const transport = Buffer.from(name, "utf8").toString("latin1");
    assert.equal(decodeMultipartFilename(transport), name);
  }
});
test("already Unicode and legacy invalid UTF-8 are not guessed or repeatedly decoded", () => {
  for (const name of ["合同.pdf", "café.pdf", "plain.pdf", "😀.pdf", "è坏.pdf"]) assert.equal(decodeMultipartFilename(name), name);
  assert.equal(decodeMultipartFilename(Buffer.from("Ã©.pdf").toString("latin1")), "Ã©.pdf");
});
