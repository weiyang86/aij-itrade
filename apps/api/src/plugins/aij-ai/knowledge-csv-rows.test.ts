import assert from "node:assert/strict";
import test from "node:test";
import { KNOWLEDGE_CSV_LIMITS, KnowledgeCsvError, parseKnowledgeCsv, parseKnowledgeCsvRows } from "./knowledge-csv-parser";

test("structured import preserves original quoted cells and knowledge text formatting", () => {
  const csv = '\uFEFF documentCode ,title,content\r\ndoc-1,"合成,合同","line one\nline ""two"""\r\n';
  assert.deepEqual(parseKnowledgeCsvRows(csv), { headers: ["documentCode", "title", "content"], rows: [["doc-1", "合成,合同", 'line one\nline "two"']] });
  assert.equal(parseKnowledgeCsv(csv), 'Row 1\ndocumentCode: doc-1\ntitle: 合成,合同\ncontent: line one\n  line "two"');
});

test("structured API cannot bypass original malformed CSV rejection", () => {
  for (const csv of ['code, code\na,b', 'code,title\na', 'code,title\na,"unclosed', 'code,title\na,"quoted"x', 'code,title\na,\u0000bad', 'code,title\na,b\r']) {
    assert.throws(() => parseKnowledgeCsvRows(csv), KnowledgeCsvError);
    assert.throws(() => parseKnowledgeCsv(csv), KnowledgeCsvError);
  }
});

test("structured API enforces original byte, row and cell limits", () => {
  const overRows = 'a\n' + Array.from({ length: KNOWLEDGE_CSV_LIMITS.rows + 1 }, () => 'x\n').join('');
  const overCell = 'a\n' + 'x'.repeat(KNOWLEDGE_CSV_LIMITS.cellCharacters + 1);
  const overBytes = 'a\n' + 'x'.repeat(KNOWLEDGE_CSV_LIMITS.bytes);
  for (const csv of [overRows, overCell, overBytes]) assert.throws(() => parseKnowledgeCsvRows(csv), KnowledgeCsvError);
});

test("structured import keeps code-point and embedded newline values without formula evaluation", () => {
  assert.deepEqual(parseKnowledgeCsvRows('a,b\n🧪,=1+1\nnext,"first\nsecond"'), {
    headers: ['a', 'b'], rows: [['🧪', '=1+1'], ['next', 'first\nsecond']],
  });
});
