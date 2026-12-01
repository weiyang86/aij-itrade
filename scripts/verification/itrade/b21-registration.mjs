const effects = { writes: ['.artifacts/'], services: [], testDatabase: false, uniqueWriter: false };
const step = (id, mode, detail) => ({ id, kind: 'check', command: [process.execPath, 'scripts/verification/itrade/b21-checks.mjs', mode],
  files: ['scripts/verification/itrade/b21-checks.mjs'], verification: [detail], effects });
const prerequisites = [{ id: 'pinned-independent-runtime', kind: 'check', command: [process.execPath, 'scripts/verification/itrade/baseline-check.mjs', 'environment'],
  files: ['scripts/verification/itrade/baseline-check.mjs'], verification: ['Existing independent Node24/pinned pnpm and unchanged lock'], effects }];
export const b21Registration = {
  'IT-014-D': { title: 'IT-B21-E 知识工作区按入口装配与冷启动修复', prerequisites, steps: [
    { id: 'actual-knowledge-entrances', kind: 'check', command: [process.execPath, 'scripts/ai-itrade/b21-knowledge-view-read.mjs', '--read-only'], files: ['scripts/ai-itrade/b21-knowledge-view-read.mjs'], verification: ['Actual authenticated direct entrances, one mounted panel, successful original saved rows, matching network resources and real hash-link navigation'], effects },
    step('existing-host-regression', 'host', 'Existing marketing host and controlled task navigation remains unchanged'),
    { id: 'complete-web-types', kind: 'check', command: ['pnpm', '--filter', '@aij/web', 'typecheck'], files: [], verification: ['Full actual Web types after shared host repair'], effects },
    step('exact-b21-lint', 'lint', 'Changed shared host and original B21 code/tools lint'),
  ] },
  'IT-014-C': { title: 'IT-B21-A 持久分块驱动知识问答与准确引用', prerequisites, steps: [step('actual-indexed-question-producer-and-ui', 'indexed', 'Original question evidence uses only persisted authorized ranges; actual producer/SDK/UI contracts and targeted tests')] },
  'IT-019-C': { title: 'IT-B21-B 保存方案驱动原营销文案生成', prerequisites, steps: [step('actual-plan-generation-producer-and-ui', 'plan-copy', 'Canonical original generation and version UI with exact immutable plan binding; source guards and original fixed input')] },
  'IT-044-D': { title: 'IT-B21-C 企业业务审计脱敏CSV导出', prerequisites, steps: [step('same-owner-bounded-export', 'audit-export', 'Original SysUser scope and CSV white-list, permission/audit/header contracts; no shadow logs')] },
  'IT-004-Y': { title: 'IT-B21-D 分块问答方案文案及审计导出契约工具', prerequisites, steps: [step('actual-producer-contract-tools', 'tools', 'Dedicated no-paid harness and actual producer/decoder checks; tools do not count as business modules')] },
  'IT-004-Z': { title: 'IT-B21-M 分块问答与方案文案共享装配及真实验收', prerequisites, steps: [
    step('original-owners-and-per-request-authority', 'owners', 'Original knowledge retention/evidence, marketing generic bypass protection, BusinessAccess and Admin access regressions'),
    step('original-workbench-and-source-selection', 'host', 'Step-only navigation does not mutate task/source version; original controlled host regression'),
    { id: 'complete-api-types', kind: 'check', command: ['pnpm', '--filter', '@aij/api', 'typecheck'], files: [], verification: ['Full actual API source and test types'], effects },
    { id: 'complete-web-types', kind: 'check', command: ['pnpm', '--filter', '@aij/web', 'typecheck'], files: [], verification: ['Full actual Web host and new components types'], effects },
    step('real-business-and-original-budget-evidence', 'evidence', 'Real HTTP/native supplier flows, actual references/history/export/revocation and unchanged original ledger history'),
    step('exact-b21-lint', 'lint', 'Only current batch changed code/tools; no unrelated heavy build'),
  ] },
};
