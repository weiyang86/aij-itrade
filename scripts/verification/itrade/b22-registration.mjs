const effects = { writes: ['.artifacts/'], services: [], testDatabase: false, uniqueWriter: false };
const step = (id, mode, detail) => ({ id, kind: 'check', command: [process.execPath, 'scripts/verification/itrade/b22-checks.mjs', mode],
  files: ['scripts/verification/itrade/b22-checks.mjs'], verification: [detail], effects });
const prerequisites = [{ id: 'independent-node24-and-locked-pnpm', command: [process.execPath, 'scripts/verification/itrade/baseline-check.mjs', 'environment'],
  files: ['scripts/verification/itrade/baseline-check.mjs'], verification: ['Original independent runtime and exact existing lock, no Foundation mutation'], effects }];
export const b22Registration = {
  'IT-019-D': { title: 'IT-B22-A 营销主流程与原型布局收口', prerequisites, steps: [step('actual-marketing-controls-and-retained-editors', 'marketing', 'Original controlled task/plan/copy owners, stage-only no effects and preserved editor lifetimes')] },
  'IT-025-D': { title: 'IT-B22-B 贸易处理主流程与原型布局收口', prerequisites, steps: [step('actual-trade-panels-and-editor-lifetime', 'trade', 'Original trade/PDF/recognition/analysis/report contracts and actual React lifecycle fixtures; doubles are not real business acceptance')] },
  'IT-014-E': { title: 'IT-B22-C 企业资料与来源问答产品化展示', prerequisites, steps: [step('actual-knowledge-producer-and-view-contracts', 'knowledge', 'Actual serialized producer, exact references and original lifecycle/permission boundaries retained')] },
  'IT-049-A': { title: 'IT-B22-M 客户版本装配预算恢复与部署准备', prerequisites, steps: [
    step('authorized-navigation-original-campaign-and-production-origin', 'assembly', 'Original navigation only, current task source read and original review/publication; opt-in production HTTPS origin does not relax local or other product contracts'),
    { id: 'complete-api-types', kind: 'check', command: ['pnpm', '--filter', '@aij/api', 'typecheck'], files: [], verification: ['Full API source and test types'], effects },
    { id: 'complete-web-types', kind: 'check', command: ['pnpm', '--filter', '@aij/web', 'typecheck'], files: [], verification: ['Full actual Web types after all shared assembly'], effects },
    step('exact-batch-lint', 'lint', 'Only changed B22 source, tests and delivery tools lint'),
    step('real-native-build-and-original-budget-evidence', 'evidence', 'Actually executed local native business flow, production build and guarded original cumulative quota; remote server remains separately NOT_RUN'),
  ] },
};
