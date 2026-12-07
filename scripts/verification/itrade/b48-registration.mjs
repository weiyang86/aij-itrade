const effects = { writes: ['.artifacts/'], services: [], testDatabase: false, uniqueWriter: false };
export const b48Registration = {
  'IT-070-C': {
    title: 'IT-B48 业务迁移包合同与加密校验',
    prerequisites: [{ id: 'pinned-environment', kind: 'check', command: [process.execPath, 'scripts/verification/itrade/baseline-check.mjs', 'environment'], files: [], verification: ['Original isolated project environment'], effects }],
    steps: [{ id: 'authenticated-migration-format', kind: 'check', command: [process.execPath, '--test', 'scripts/ai-itrade/migration/format.test.mjs'], files: ['scripts/ai-itrade/migration/format.mjs', 'scripts/ai-itrade/migration/format.test.mjs'], verification: ['Versioned business scope, exact bytes and references, AES-GCM tamper rejection, original bounds and no identity/secret payload'], effects }],
  },
};
