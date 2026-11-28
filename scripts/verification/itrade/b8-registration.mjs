import { b8FeatureRegistration } from './b8-feature-registration.mjs';
import { b8IntegrationRegistration } from './b8-integration-registration.mjs';
const effects = { writes: ['.artifacts/'], services: [], testDatabase: false, uniqueWriter: false };
const environment = { id: 'node-and-pinned-package-manager', command: [process.execPath, 'scripts/verification/itrade/baseline-check.mjs', 'environment'], files: ['package.json', 'pnpm-lock.yaml'], verification: ['Node24和锁定pnpm，业务仓独立依赖'], effects };
const step = (id, command, files, verification) => ({ id, kind: 'check', command, files, verification: [verification], effects });
export const b8Registration = {
  ...b8FeatureRegistration,
  ...b8IntegrationRegistration,
  'IT-011-B': {
    title: 'IT-B8-F 贸易模型桥接与原文档事务接入', prerequisites: [environment],
    steps: [
      step('fixed-trade-marketing-and-original-ai-owner-targets', ['pnpm', '--filter', '@aij/api', 'exec', 'node', '--test', '-r', 'ts-node/register',
        'src/plugins/ai-itrade/model-execution/marketing-model.test.ts', 'src/plugins/ai-itrade/model-execution/trade-model.test.ts',
        'src/plugins/aij-ai/ai-center-request-limit.test.ts', 'src/plugins/aij-ai/ai-center-private-agents.test.ts'],
      ['apps/api/src/plugins/ai-itrade/model-execution/fixed-agent-model.service.ts', 'apps/api/src/plugins/ai-itrade/model-execution/trade-model.service.ts'],
      'B7原营销桥接全部回归、新固定贸易输入/Prompt/项目/Run/Trace/错误投影及原预算和私有snapshot；全部目标模拟，不冒充真实供应商'),
      step('original-document-owner-transaction-and-business-gate', ['pnpm', '--filter', '@aij/api', 'exec', 'node', '--test', '-r', 'ts-node/register',
        'src/plugins/ai-itrade/trade-documents/trade-documents.test.ts', 'src/plugins/ai-itrade/business-access/business-access.test.ts'],
      ['apps/api/src/plugins/ai-itrade/trade-documents/trade-documents.service.ts', 'apps/api/src/plugins/ai-itrade/business-access/business-access.service.ts'],
      '原文档12目标含scope.tx追加复用不嵌套gate与409零写入、原企业门禁回归；HTTP/PG审计回滚另由模块正式验收'),
      step('trade-bridge-full-api-types', ['pnpm', '--filter', '@aij/api', 'typecheck'],
        ['apps/api/src/plugins/ai-itrade/ai-itrade-runtime.module.ts'], '完整API源码和测试类型，原owner延迟装配'),
      step('trade-bridge-scoped-lint', ['pnpm', 'exec', 'eslint', 'apps/api/src/plugins/ai-itrade/model-execution',
        'apps/api/src/plugins/ai-itrade/trade-documents/trade-documents.service.ts', 'apps/api/src/plugins/ai-itrade/trade-documents/trade-documents.test.ts',
        'apps/api/src/plugins/ai-itrade/business-access/business-access.service.ts', 'apps/api/src/plugins/ai-itrade/ai-itrade-runtime.module.ts',
        'scripts/verification/itrade/b8-registration.mjs', '--max-warnings=0'],
      ['scripts/verification/itrade/registration.mjs'], '本卡共享缝/固定投影及正式登记定向lint，真实业务门禁通过后才独立卡Done')
    ]
  }
};
