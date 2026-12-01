import "reflect-metadata";
import assert from "node:assert/strict";
import { test } from "node:test";
import { indexedApplicationEvidence, indexedReference } from "./indexed-evidence";

test("indexed evidence excludes matching text outside actual supplied persisted ranges, translates UTF16 offsets", () => {
  const content = "Outside forbidden warranty ninety years.\n😀 Synthetic sample: warranty ten years.\nUnrelated final paragraph.";
  const start = content.indexOf("😀"), end = content.indexOf("\nUnrelated");
  const doc = { id: "c000000000000000000000001", documentCode: "b21-synthetic", title: "Synthetic note", content, updatedAt: new Date("2026-12-02T00:00:00Z") };
  const found = indexedApplicationEvidence("sample warranty", doc, [{ start, end }]);
  assert.equal(found.result, "EVIDENCE_FOUND");
  for (const citation of found.citations) for (const quote of citation.locations) {
    assert.ok(quote.start >= start && quote.end <= end);
    assert.equal(content.slice(quote.start, quote.end), quote.text);
    assert.ok(!quote.text.includes("ninety"));
  }
  assert.equal(indexedApplicationEvidence("forbidden ninety", doc, [{ start, end }]).result, "REFUSED");
  assert.throws(() => indexedApplicationEvidence("warranty", doc, [{ start, end: content.length + 1 }]));
});
test("immutable retrieval reference rejects duplicate chunks, invalid bounds, oversized context and non-UUID selectors", () => {
  const id = "2da438e8-cbdd-4905-9aad-fffb1fe1dffd";
  const good = { mode: "chunk-lexical/v1", indexId: id, indexVersion: 2, sourceDigest: "a".repeat(64), chunks: [{ id, start: 2, end: 802 }] };
  assert.deepEqual(indexedReference(good), good);
  for (const bad of [{ ...good, indexId: "../other" }, { ...good, chunks: [...good.chunks, ...good.chunks] },
    { ...good, chunks: [{ id, start: 1, end: 7002 }] }, { ...good, chunks: [{ id, start: -1, end: 5 }] }, { ...good, indexVersion: 0 }]) assert.throws(() => indexedReference(bad));
});
test("ranked overlapping chunks produce ordered, nonoverlapping exact citations", () => {
  const content = "Synthetic payment is after inspection.\nSynthetic delivery needs review.\nPayment terms require review.";
  const doc = { id: "c000000000000000000000002", documentCode: "b21-overlap", title: "Synthetic", content, updatedAt: new Date("2026-12-02T00:00:00Z") };
  const second = content.indexOf("Synthetic delivery"), third = content.indexOf("Payment terms");
  const result = indexedApplicationEvidence("payment review", doc, [{ start: second, end: content.length }, { start: 0, end: third }]);
  assert.equal(result.result, "EVIDENCE_FOUND");
  const locations = result.citations[0].locations;
  for (let n = 0; n < locations.length; n++) {
    assert.equal(content.slice(locations[n].start, locations[n].end), locations[n].text);
    if (n) assert.ok(locations[n].start >= locations[n - 1].end);
  }
});
