const effects = { writes: ['.artifacts/'], services: [], testDatabase: false, uniqueWriter: false };
const environment = { id: 'node-and-pinned-package-manager', command: [process.execPath, 'scripts/verification/itrade/baseline-check.mjs', 'environment'], files: ['package.json', 'pnpm-lock.yaml'], verification: ['Node24/锁定pnpm，独立业务仓'], effects };
const step = (id, command, files, verification) => ({ id, kind: 'check', command, files, verification: [verification], effects });
const api = files => ['pnpm', '--filter', '@aij/api', 'exec', 'node', '--test', '-r', 'ts-node/register', ...files];
const web = files => [process.execPath, '--test', ...files];
const task = (title, steps) => ({ title, prerequisites: [environment], steps });
export const b8FeatureRegistration = {
  'IT-022-C': task('IT-B8-A 贸易文本识别与人工更正版本闭环', [
    step('recognition-service-original-owner-and-source-targets', api(['src/plugins/ai-itrade/trade-recognition/trade-recognition.test.ts']), ['apps/api/src/plugins/ai-itrade/trade-recognition/trade-recognition.service.ts'], '严格模型结构/精确引用/保存源版本/同key/原短事务/迟到结果/原审计与拒绝目标；实际供应商与PG归M门禁'),
    step('recognition-ui-document-and-fence-regression', web(['apps/web/app/ai-itrade/_components/trade-workbench/recognition.test.mjs', 'apps/web/app/ai-itrade/_components/trade-workbench/trade-documents.test.mjs', 'apps/web/app/ai-itrade/_components/trade-workbench/trade-workbench.test.mjs', 'apps/web/app/ai-itrade/_host/side-effect-fence.test.mjs']), ['apps/web/app/ai-itrade/_components/trade-workbench/trade-documents-panel.tsx'], '识别/人工文档/原组件与旧响应围栏，模拟不冒充原生页面；M完整类型/lint/真实门禁后才Done'),
  ]),
  'IT-024-C': task('IT-B8-H 原贸易报告AI来源快照与历史兼容', [
    step('report-v1-v2-source-integrity-targets', api(['src/plugins/ai-itrade/trade-reports/trade-reports.test.ts']), ['apps/api/src/plugins/ai-itrade/trade-reports/trade-reports.service.ts'], 'v2已接受识别来源/最近人工版本/只读白名单/原报告授权审计与旧v1字节目标'),
    step('report-ui-source-and-export-guard-targets', web(['apps/web/app/ai-itrade/_components/trade-workbench/trade-reports.test.mjs']), ['apps/web/app/ai-itrade/_components/trade-workbench/reports-source.ts'], '真实版本标题、识别建议/人工分开、旧源标记、越权/取消/迟到导出保护；真实v1HTTP比对归M'),
  ]),
  'IT-009-A': task('IT-B8-E 站内消息投递与本人收件箱闭环', [
    step('in-app-original-provider-transaction-targets', api(['src/plugins/aij-notification/in-app/in-app.test.ts']), ['apps/api/src/plugins/aij-notification/in-app/in-app-notification-provider.ts'], '原通知Provider/幂等receipt/唯一Job owner、项目/本人SQL范围、审计回滚和最终会话重检目标；不把声明当投递'),
    step('inbox-ui-cancellation-identity-and-read-targets', web(['apps/web/app/components/client-inbox/client-inbox.test.mjs']), ['apps/web/app/components/client-inbox/client-inbox.tsx'], '本人UI分页/未读已读/输入/原React结构与身份清空；真实跨项目缺口仍需独立真实证据，不因本代码门禁PASS关闭完整卡'),
  ]),
  'IT-020-A': task('IT-B8-B 营销活动草稿与标准模板版本管理', [
    step('campaign-source-version-and-original-parent-targets', api(['src/plugins/ai-itrade/campaigns/campaigns.test.ts']), ['apps/api/src/plugins/ai-itrade/campaigns/campaigns.service.ts'], '原已保存营销结果来源、企业/parent防御、幂等/版本和原事务目标；审核发布保持未接入'),
    step('campaign-ui-state-history-and-fence-targets', web(['apps/web/app/ai-itrade/_components/campaign-workbench/campaign-workbench.test.mjs']), ['apps/web/app/ai-itrade/_components/campaign-workbench/campaign-workbench.tsx'], '来源冻结/dirty/未知结果同key重试/409重读/历史只读/身份围栏；实际HTTP和宿主归M'),
  ]),
  'IT-022-D': task('IT-B8-G 贸易识别真实HTTP验收工具', [
    step('trade-http-tool-safety-and-source-contract', web(['scripts/verification/itrade/b8-trade-recognition/contract.test.mjs']), ['scripts/verification/itrade/b8-trade-recognition/main.mjs'], '显式执行与付费开关、固定目标/三key/精确quote及脱敏纯目标；真实G证据独立保存'),
  ]),
  'IT-009-B': task('IT-B8-I 收件箱真实异步与HTTP验收工具', [
    step('inbox-http-tool-safety-and-receipt-contract', web(['scripts/verification/itrade/b8-in-app/contract.test.mjs']), ['scripts/verification/itrade/b8-in-app/main.mjs'], '真实原通知枚举/原Auth信封与header CID、严格DTO、显式故障fixture和未测保持INCOMPLETE的纯合同；不能冒充真实跨项目通过'),
  ]),
  'IT-020-B': task('IT-B8-J 活动草稿真实HTTP验收工具', [
    step('campaign-http-tool-safety-and-audit-contract', web(['scripts/verification/itrade/b8-campaigns/contract.test.mjs']), ['scripts/verification/itrade/b8-campaigns/main.mjs'], '零模型请求、真实保存源、显式fixture、原审计parent/早期不可信ID及脱敏纯目标；实际J全部223检查另有原证据'),
  ]),
  'IT-020-C': task('IT-B8-K 活动草稿真实来源选择与客户端装配组件', [
    step('source-picker-pagination-version-and-identity-targets', web(['apps/web/app/ai-itrade/_host/b8-client-modules/campaign-workspace.test.mjs']), ['apps/web/app/ai-itrade/_host/b8-client-modules/campaign-workspace-contents.tsx'], '任务/generation真实合同分页、已保存历史版本、只读/失败/旧响应和组件结构15目标'),
    step('source-picker-local-strict', ['pnpm', 'exec', 'tsc', '-p', 'apps/web/app/ai-itrade/_host/b8-client-modules/tsconfig.json'], ['apps/web/app/ai-itrade/_host/b8-client-modules/tsconfig.json'], '独立strict，不共享依赖，真实页面另验'),
  ]),
};
