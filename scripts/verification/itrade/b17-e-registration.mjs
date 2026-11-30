const effects = { writes: ['.artifacts/'], services: [], testDatabase: false, uniqueWriter: false };
export const b17ERegistration = {
  'IT-022-I': { title: 'IT-B17-E 文件项目映射与导入约束修复', prerequisites: [{ id: 'node-and-pinned-package-manager', kind: 'check', command: [process.execPath, 'scripts/verification/itrade/baseline-check.mjs', 'environment'], files: ['package.json', 'pnpm-lock.yaml'], verification: ['Node24 and locked pnpm'], effects }], steps: [
    { id: 'deployed-additive-migration-and-real-pdf-evidence', kind: 'check', command: [process.execPath, 'scripts/verification/itrade/b17-e-evidence.mjs'],
      files: ['scripts/verification/itrade/b17-e-evidence.mjs'], verification: ['64 migrations including repeat deploy; 24 rollback-only SQL denials, three real PDF uploads/imports, real idempotency and audit rollback'], effects },
    { id: 'exact-scope-lint', kind: 'check', command: ['pnpm', 'exec', 'eslint', 'scripts/ai-itrade/b17-project-scope-check.mjs', 'scripts/verification/itrade/b17-e-evidence.mjs', 'scripts/verification/itrade/b17-e-registration.mjs', '--max-warnings=0'],
      files: ['scripts/ai-itrade/b17-project-scope-check.mjs'], verification: ['Only SQL proposal, additive migration, exact refusal/evidence tools; no applied migration rewrite'], effects },
  ] },
};
