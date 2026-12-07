const effects = { writes: ['.artifacts/'], services: [], testDatabase: false, uniqueWriter: false };
export const b48Registration = {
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
