const effects = { writes: ['.artifacts/'], services: [], testDatabase: false, uniqueWriter: false };
export const b48Registration = {
  'IT-070-M': {
    title: 'IT-B48 业务迁移实包与部署验收',
    prerequisites: [
      { id: 'pinned-environment', kind: 'check', command: [process.execPath, 'scripts/verification/itrade/baseline-check.mjs', 'environment'], files: [], verification: ['Original isolated project environment'], effects },
      { id: 'test-database-target', kind: 'check', command: [process.execPath, 'scripts/ai-itrade/test-database.mjs', 'check'], files: ['scripts/ai-itrade/test-database.mjs'], verification: ['Original test instance/container/user/volume identity before read-only preservation'], effects: { writes: ['.artifacts/itrade-test/'], services: ['owned ai_itrade_test 127.0.0.1:55440'], testDatabase: true, uniqueWriter: true } },
    ],
    steps: [
      { id: 'portable-migration-targets', kind: 'check', command: [process.execPath, '--test', ...['format', 'export', 'import', 'transport', 'cli'].map(name => `scripts/ai-itrade/migration/${name}.test.mjs`)], files: [], verification: ['68 focused crypto/export/import/CLI/transport checks; no dependency install'], effects },
      { id: 'migration-scope-lint', kind: 'check', command: [process.execPath, 'node_modules/eslint/bin/eslint.js', '--max-warnings=0', ...['format', 'format.test', 'export', 'export.test', 'import', 'import.test', 'private-io', 'http', 'cli', 'cli.test', 'transport.test', 'example'].map(name => `scripts/ai-itrade/migration/${name}.mjs`), ...['acceptance', 'http', 'delivery', 'proof'].map(name => `scripts/ai-itrade/b48-${name}.mjs`), 'scripts/verification/itrade/b48-registration.mjs'], files: [], verification: ['Scoped lint over migration tools, tests, acceptance and registry'], effects },
      { id: 'original-data-and-billing-preservation', kind: 'check', command: [process.execPath, 'scripts/ai-itrade/b48-acceptance.mjs', 'verify'], files: [], verification: ['Original 17 business-table row multisets and 79 model reservations/budget preserved; no new model call'], effects: { writes: ['.artifacts/itrade-test/'], services: ['owned ai_itrade_test 127.0.0.1:55440 read-only verification'], testDatabase: true, uniqueWriter: true } },
      { id: 'actual-packages-and-http-proof', kind: 'check', command: [process.execPath, 'scripts/ai-itrade/b48-proof.mjs'], files: ['scripts/ai-itrade/b48-proof.mjs'], verification: ['Real original API 40-item synthetic and 137-item selected-current imports/repeats, controlled lost acknowledgement reconciliation and denied knowledge grants, authenticated actual/history packages, standalone 68 checks and Git exclusion'], effects },
      { id: 'migration-diff-check', kind: 'check', command: ['git', 'diff', '--check'], files: [], verification: ['Whitespace and merge-marker-free working diff'], effects },
    ],
  },
  'IT-070-B': {
    title: 'IT-B48 业务资料导入与断点核验',
    prerequisites: [{ id: 'pinned-environment', kind: 'check', command: [process.execPath, 'scripts/verification/itrade/baseline-check.mjs', 'environment'], files: [], verification: ['Original isolated project environment'], effects }],
    steps: [{ id: 'durable-content-import', kind: 'check', command: [process.execPath, '--test', 'scripts/ai-itrade/migration/import.test.mjs'], files: ['scripts/ai-itrade/migration/format.mjs', 'scripts/ai-itrade/migration/import.mjs', 'scripts/ai-itrade/migration/import.test.mjs'], verification: ['Target identity remapping, original content ownership and idempotency, durable unknown-write fence, full readback and no AI/publish'], effects }],
  },
  'IT-070-A': {
    title: 'IT-B48 业务资料授权导出',
    prerequisites: [{ id: 'pinned-environment', kind: 'check', command: [process.execPath, 'scripts/verification/itrade/baseline-check.mjs', 'environment'], files: [], verification: ['Original isolated project environment'], effects }],
    steps: [{ id: 'authorized-content-export', kind: 'check', command: [process.execPath, '--test', 'scripts/ai-itrade/migration/format.test.mjs', 'scripts/ai-itrade/migration/export.test.mjs'], files: ['scripts/ai-itrade/migration/format.mjs', 'scripts/ai-itrade/migration/export.mjs', 'scripts/ai-itrade/migration/export.test.mjs'], verification: ['Original GET/export owners, complete pagination and source recheck, byte fidelity, unchanged failed state and denial without writes'], effects }],
  },
  'IT-070-C': {
    title: 'IT-B48 业务迁移包合同与加密校验',
    prerequisites: [{ id: 'pinned-environment', kind: 'check', command: [process.execPath, 'scripts/verification/itrade/baseline-check.mjs', 'environment'], files: [], verification: ['Original isolated project environment'], effects }],
    steps: [{ id: 'authenticated-migration-format', kind: 'check', command: [process.execPath, '--test', 'scripts/ai-itrade/migration/format.test.mjs'], files: ['scripts/ai-itrade/migration/format.mjs', 'scripts/ai-itrade/migration/format.test.mjs'], verification: ['Versioned business scope, exact bytes and references, AES-GCM tamper rejection, original bounds and no identity/secret payload'], effects }],
  },
};
