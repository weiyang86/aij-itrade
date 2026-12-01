const effects = { writes: ['.artifacts/'], services: [], testDatabase: false, uniqueWriter: false };
const step = (id, command, detail) => ({ id, kind: 'check', command, files: ['scripts/verification/itrade/b20-checks.mjs'], verification: [detail], effects });
const prerequisites = [step('pinned-independent-runtime', [process.execPath, 'scripts/verification/itrade/baseline-check.mjs', 'environment'], 'Independent Node24 and pinned pnpm, unchanged lock')];
const check = mode => [process.execPath, 'scripts/verification/itrade/b20-checks.mjs', mode];
export const b20Registration = {
  'IT-013-A': { title: 'IT-B20-A 知识分块索引与授权检索服务', prerequisites,
    steps: [step('persisted-index-authority-and-serialization', check('index'), 'Real service/SQL adapter/chunker plus source-CAS and actual JSONB shape regressions; candidate units are simulated, real HTTP linked separately')] },
  'IT-014-B': { title: 'IT-B20-B 知识索引与来源定位工作台', prerequisites,
    steps: [step('actual-index-producer-sdk-and-controlled-ui', check('index-ui'), 'Actual producer-to-decoder, original SDK CID, state/fences/keyboard; component transport is simulated, native proof root-owned')] },
  'IT-019-A': { title: 'IT-B20-C 营销洞察方案生成与版本服务', prerequisites,
    steps: [step('plan-service-source-runtime-and-immutable-version-contract', check('plan'), 'Exact original claims, bounded quote/occurrence, original runtime contract, CAS and failure atomicity')] },
  'IT-019-B': { title: 'IT-B20-D 营销洞察方案工作台', prerequisites,
    steps: [step('actual-plan-producer-sdk-and-controlled-ui', check('plan-ui'), 'Actual producer shape and original fences, no paid request in unit suite')] },
  'IT-004-X': { title: 'IT-B20-M 知识索引与营销方案共享装配及真实验收', prerequisites, steps: [
    step('original-source-session-gate-and-cumulative-budget', check('original-owners'), 'Original query scope and request ceiling stay authoritative across calendar boundaries'),
    step('original-sdk-header-boundary', check('sdk'), 'Optional bounded CID retained; response bodies still protected; original SDK suite'),
    step('original-marketing-host-and-step-regression', check('host'), 'Real plan step replaces placeholder without changing original task persistence'),
    step('complete-api-types', ['pnpm', '--filter', '@aij/api', 'typecheck'], 'Full source and test types after original-owner/runtime wiring'),
    step('complete-web-types', ['pnpm', '--filter', '@aij/web', 'typecheck'], 'Full source types after original host and source/plan components'),
    step('actual-http-native-model-evidence', check('evidence'), 'Real isolated persistence/security, native generation/version/export and original budget/Trace'),
    step('exact-b20-lint', check('lint'), 'Only B20 changed code/tools, no unrelated heavy build'),
  ] },
};
