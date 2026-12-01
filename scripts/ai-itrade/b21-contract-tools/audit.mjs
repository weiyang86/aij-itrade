import assert from 'node:assert/strict';

/** RFC4180 reader for ASSERTIONS, not a replacement business exporter. Preserves quoted newlines. */
export function readCsv(input) {
  const text = input.replace(/^\ufeff/, ''), rows = []; let row = [], cell = '', quoted = false, closed = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') { cell += c; continue; }
      if (text[i + 1] === '"') { cell += '"'; i++; } else { quoted = false; closed = true; }
      continue;
    }
    if (c === '"') { assert.ok(!cell && !closed, 'B21_CSV_INVALID_QUOTE'); quoted = true; continue; }
    if (c === ',' || c === '\r' || c === '\n') {
      row.push(cell); cell = ''; closed = false;
      if (c !== ',') { rows.push(row); row = []; if (c === '\r' && text[i + 1] === '\n') i++; }
      continue;
    }
    assert.equal(closed, false, 'B21_CSV_TRAILING_TEXT'); cell += c;
  }
  assert.equal(quoted, false, 'B21_CSV_UNCLOSED_QUOTE');
  if (cell || row.length || closed) { row.push(cell); rows.push(row); }
  assert.ok(rows.every(r => r.length === rows[0].length), 'B21_CSV_RAGGED_ROWS');
  return rows;
}

/** Reuses original audit DTO/serializer/UI and the existing CSV owner while C is supplied separately. */
export async function runOriginalAuditContract(s) {
  const sample = await s.auditProducer.generateBusinessAuditSamples(), q = sample.requests.list;
  for (const [kind, value] of Object.entries(sample.byKind)) {
    for (const key of ['list', 'empty', 'paged']) {
      assert.deepEqual(s.auditModel.auditPage(value[key], kind, { ...q, page: value[key].page }), value[key]);
    }
    assert.deepEqual(s.auditModel.row(value.detail, kind, q, value.detail.id), value.detail);
    assert.deepEqual(s.auditModel.row(value.failedDetail, kind, q, value.failedDetail.id), value.failedDetail);
  }
  for (const error of Object.values(sample.errors)) {
    assert.ok([400, 401, 403, 404, 503].includes(error.status));
    assert.equal(error.body.success, false); assert.equal(error.body.data, null);
  }
  const vectors = ['=1+1', ' +SUM(A1)', '-1', '@command', '\ttab', '\nline', 'quote"comma,new\nline', 'ordinary'];
  const encoded = s.csv.leadCsv([vectors]), decoded = readCsv(encoded);
  assert.equal(decoded.length, 1);
  for (let i = 0; i < vectors.length; i++) {
    const dangerous = /^\s*[=+\-@]/u.test(vectors[i]) || /^[\t\r\n]/u.test(vectors[i]);
    assert.equal(decoded[0][i], (dangerous ? "'" : '') + vectors[i]);
    assert.equal(s.csv.leadCsvCell(vectors[i]), s.csv.leadCsv([ [vectors[i]] ]).slice(1, -2));
  }
  return ['original-audit-producer-to-UI-four-kinds-empty-page-detail-null-errors', 'original-CSV-owner-formula-quote-comma-newline-protection'];
}

/** Actual C producer samples, original envelopes and its real runtime/download adapter. */
export async function runAuditExportContract(s) {
  const c = s.auditExport; assert.ok(c, 'B21_ACTUAL_C_SOURCE_REQUIRED');
  const samples = await c.producer.generateAuditExportSamples(), q = samples.query;
  const original = await s.auditProducer.generateBusinessAuditSamples();
  const oldFetch = globalThis.fetch;
  try {
    for (const [kind, sample] of Object.entries(samples.byKind)) {
      for (const key of ['value', 'empty']) {
        assert.equal(c.model.validateAuditExport(sample[key], kind, q), sample[key]);
        assert.deepEqual(readCsv(sample[key].csv)[0], c.serializer.AUDIT_EXPORT_COLUMNS);
      }
      assert.deepEqual(c.model.exportDirectory(sample.directory, kind), sample.directory);
      const fence = new s.Fence(); fence.activate(); const downloads = [], calls = [];
      const api = c.api.createEnterpriseAuditExportApi(s.sdk.createClientApi(() => 'https://b21.invalid/api'), fence, v => downloads.push(v));
      globalThis.fetch = async (url, init) => {
        calls.push({ url: new URL(url), init });
        return new Response(JSON.stringify(url.endsWith('/export-directory') ? sample.directoryEnvelope : sample.envelope),
          { headers: { 'content-type': 'application/json' } });
      };
      await api.directory(kind);
      const value = await api.export(kind, q); api.deliver(value);
      assert.equal(downloads.length, 1); assert.deepEqual(downloads[0], sample.value);
      assert.throws(() => api.deliver(value)); assert.throws(() => api.deliver(structuredClone(value)));
      for (const call of calls) {
        assert.equal(call.init.credentials, 'include'); assert.equal(call.init.cache, 'no-store');
        assert.equal(call.init.method ?? 'GET', 'GET');
        assert.equal(call.url.searchParams.has('page'), false); assert.equal(call.url.searchParams.has('pageSize'), false);
      }
      // Same-range assertion bridge consumes actual original-list bytes and C's real serializer.
      const list = s.auditSerializer.serializeAuditPage({ items: [s.auditProducer.sampleRow(kind)], total: 1 }, kind,
        { ...original.requests.list, page: 1, pageSize: 50 });
      const rangeExport = c.serializer.serializeAuditExport(list.items, kind, q);
      await runAuditExportHttp({ sources: s, kind, selectors: q, request: async path => ({
        data: path.endsWith('/export-directory') ? sample.directory : path.includes('/export?') ? rangeExport : list,
        response: { headers: new Headers({ 'content-type': 'application/json', 'cache-control': 'private, no-store' }) },
      }) });
    }
  } finally { globalThis.fetch = oldFetch; }
  return ['actual-C-export-serializer-to-UI-four-kinds-empty-metadata-and-original-SDK-one-use-download',
    'actual-original-list-and-C-serializer-same-range-assertion-bridge-in-process'];
}

/** Root supplies the ACTUAL C route/serializer contract. This tool never guesses export paths or headers. */
export async function runSameRangeAuditHttp({ readPage, exportCsv, selectors, columns, projectRow, maxRows = 500 }) {
  assert.ok(typeof readPage === 'function' && typeof exportCsv === 'function' && typeof projectRow === 'function');
  assert.ok(Array.isArray(columns) && columns.length > 0);
  assert.ok(selectors.from && selectors.to && maxRows === 500, 'B21_BOUNDED_SAME_RANGE_REQUIRED');
  const frozen = Object.freeze({ ...selectors }), rows = [];
  let total;
  for (let page = 1; ; page++) {
    const value = await readPage({ ...frozen, page, pageSize: 50 });
    assert.equal(value.page, page); assert.equal(value.pageSize, 50);
    assert.ok(Number.isInteger(value.total) && value.total >= 0 && value.total <= maxRows, 'B21_OVERFLOW_MUST_NOT_TRUNCATE');
    if (total !== undefined) assert.equal(value.total, total, 'B21_RANGE_CHANGED_DURING_EVIDENCE');
    total = value.total; rows.push(...value.items);
    assert.equal(value.items.length, Math.min(50, Math.max(0, total - (page - 1) * 50)));
    if (rows.length >= total) break;
  }
  const response = await exportCsv(frozen);
  // Actual C returns the original JSON envelope carrying CSV metadata, then uses its guarded sink.
  const text = typeof response === 'string' ? response : response.value ? response.value.csv : response.buffer.toString('utf8');
  if (response.value) {
    assert.equal(response.value.contentType, 'text/csv;charset=utf-8'); assert.equal(response.value.total, rows.length);
    assert.match(response.response.headers.get('content-type') ?? '', /^application\/json(?:;|$)/i);
    assert.equal(response.response.headers.get('content-disposition'), null, 'B21_JSON_BEFORE_GUARDED_CSV_DOWNLOAD');
    assert.match(response.response.headers.get('cache-control') ?? '', /private.*no-store/i);
  } else if (typeof response !== 'string') {
    assert.match(response.response.headers.get('content-type') ?? '', /^text\/csv(?:;|$)/i);
    assert.match(response.response.headers.get('content-disposition') ?? '', /^attachment;/i);
    assert.match(response.response.headers.get('cache-control') ?? '', /private.*no-store/i);
  }
  const csv = readCsv(text);
  assert.deepEqual(csv[0], columns, 'B21_ACTUAL_C_COLUMNS_MUST_MATCH');
  assert.equal(csv.length - 1, rows.length, 'B21_SAME_RANGE_ROW_COUNT');
  // projectRow is the root-supplied ACTUAL C projection including original formula neutralization.
  assert.deepEqual(csv.slice(1), rows.map(projectRow), 'B21_SAME_RANGE_ORDER_IDS_VALUES_AND_ESCAPING');
  return { status: 'PASS', name: 'actual-audit-list-export-identical-frozen-range-order-and-CSV-values', rows: rows.length, modelRequests: 0 };
}

/** Actual C route/columns/projection supplied from its stable source, original SysUser request supplied by root. */
export async function runAuditExportHttp({ request, kind, selectors, sources }) {
  const c = sources.auditExport; assert.ok(c && typeof request === 'function', 'B21_ACTUAL_C_AND_ORIGINAL_ADMIN_REQUEST_REQUIRED');
  const q = c.model.exportQuery(selectors), base = c.api.ENTERPRISE_AUDIT_EXPORT_PATH;
  const directory = await request(`${base}/${kind}/export-directory`, 200);
  const allowed = c.model.exportDirectory(directory.data, kind);
  assert.ok(allowed.enterprises.some(e => e.id === q.enterpriseId), 'B21_ACTUAL_EXPORT_DIRECTORY_GRANT_REQUIRED');
  return runSameRangeAuditHttp({ selectors: q, columns: c.serializer.AUDIT_EXPORT_COLUMNS,
    readPage: async input => {
      const result = await request(`${base}/${kind}?${new URLSearchParams(input)}`, 200);
      return sources.auditModel.auditPage(result.data, kind, input);
    },
    exportCsv: async frozen => {
      const result = await request(`${base}/${kind}/export?${new URLSearchParams(frozen)}`, 200);
      return { value: c.model.validateAuditExport(result.data, kind, frozen), response: result.response };
    },
    projectRow: row => readCsv(c.serializer.serializeAuditExport([row], kind, q).csv)[1],
  });
}
