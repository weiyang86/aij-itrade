const effects = { writes: ['.artifacts/'], services: [], testDatabase: false, uniqueWriter: false };
const environment = { id: 'node-and-pinned-package-manager', command: [process.execPath, 'scripts/verification/itrade/baseline-check.mjs', 'environment'],
  files: ['package.json', 'pnpm-lock.yaml'], verification: ['Node24与仓库锁定pnpm，独立业务依赖'], effects };
const step = (id, command, files, description) => ({ id, kind: 'check', command, files, verification: [description], effects });
export const b10Registration = {
  'IT-004-G': {
    title: 'IT-B10-M 授权模块共享装配与串行集成验收', prerequisites: [environment],
    steps: [
      step('b10-original-gate-model-overview-and-export-targets', ['pnpm', '--filter', '@aij/api', 'exec', 'node', '--test', '-r', 'ts-node/register',
        'src/plugins/ai-itrade/business-access/business-access.test.ts', 'src/plugins/ai-itrade/model-execution/business-question-model.test.ts',
        'src/plugins/ai-itrade/question-runtime/overview-snapshot.test.ts', 'src/plugins/ai-itrade/marketing-generation/marketing-generation.test.ts',
        'src/plugins/ai-itrade/business-overview/business-overview.test.ts', 'src/plugins/ai-itrade/business-questions/business-questions.test.ts'],
      ['apps/api/src/plugins/ai-itrade/ai-itrade-runtime.module.ts', 'apps/api/src/plugins/ai-itrade/enterprise-service.ts'], '原Gate/同Run/来源与指标/提交后导出头/解析恢复目标；模拟与真实分开'),
      step('b10-original-fence-and-integrated-restoration-targets', [process.execPath, '--test', 'apps/web/app/ai-itrade/_host/side-effect-fence.test.mjs',
        'apps/web/app/ai-itrade/_components/marketing-result-compare/marketing-result-compare.test.mjs'], ['apps/web/app/ai-itrade/_host/business-workspace-host.tsx'], '原身份/旧响应/下载fence和真实API合同的恢复交互目标'),
      step('b10-api-full-types', ['pnpm', '--filter', '@aij/api', 'typecheck'], ['apps/api/prisma/schema.prisma'], '最终完整API及测试类型'),
      step('b10-web-full-types', ['pnpm', '--filter', '@aij/web', 'typecheck'], ['apps/web/app/ai-itrade/business-questions/page.tsx'], '最终完整Web类型'),
      step('b10-root-exact-scope-lint', [process.execPath, 'scripts/verification/itrade/b10-scoped-lint.mjs'], ['scripts/verification/itrade/b10-scoped-lint.mjs'], '精确总控未提交代码和新工具lint，拒绝AppleDouble噪音'),
      step('b10-actual-http-pg-native-and-original-usage', [process.execPath, 'scripts/verification/itrade/b10-evidence.mjs'], ['scripts/verification/itrade/b10-evidence.mjs'], '99真实HTTP、原指标复算/成员与来源撤权、五题Run/Trace、PG不可变、旧报告字节、1440/390原生图及原计费；零新增请求')
    ]
  },
  'IT-004-H': {
    title: 'IT-B10-E 五问真实验收工具与拒绝矩阵', prerequisites: [environment],
    steps: [
      step('question-http-tool-no-inference-and-compensation-targets', [process.execPath, '--test', 'scripts/ai-itrade/b10-questions-acceptance/acceptance.test.mjs'], ['scripts/ai-itrade/b10-questions-acceptance/main.mjs'], '12目标：纯导入、显式执行、原范围复算、原Run不增及成员/Assignment精确恢复；替身不冒充HTTP'),
      step('question-http-tool-owned-lint', ['pnpm', 'exec', 'eslint', 'scripts/ai-itrade/b10-questions-acceptance', '--max-warnings=0'], ['scripts/ai-itrade/b10-questions-acceptance/runtime.mjs'], 'E独立验收目录lint；真实执行由M独占')
    ]
  },
  'IT-026-A': {
    title: 'IT-B10-A 五个预设问数服务与持久快照', prerequisites: [environment],
    steps: [
      step('question-five-fixed-choices-idempotency-source-and-commit-targets', ['pnpm', '--filter', '@aij/api', 'exec', 'node', '--test', '-r', 'ts-node/register', 'src/plugins/ai-itrade/business-questions/business-questions.test.ts'], ['apps/api/src/plugins/ai-itrade/business-questions/business-questions.service.ts'], '15目标：真实服务合同、本人历史、原Run复用及提交后来源重验；替身非HTTP实测'),
      step('question-service-local-strict', ['pnpm', 'exec', 'tsc', '--noEmit', '-p', 'apps/api/src/plugins/ai-itrade/business-questions/tsconfig.json'], ['apps/api/src/plugins/ai-itrade/business-questions/types.ts'], '独立API目录strict'),
      step('question-service-owned-lint', ['pnpm', 'exec', 'eslint', 'apps/api/src/plugins/ai-itrade/business-questions', '--max-warnings=0'], ['apps/api/src/plugins/ai-itrade/business-questions/ports.ts'], 'A精确范围lint；实际SQL/HTTP由M验收')
    ]
  },
  'IT-026-B': {
    title: 'IT-B10-B 五个预设问数客户端闭环', prerequisites: [environment],
    steps: [
      step('question-ui-state-and-native-fixture-targets', [process.execPath, '--test', 'apps/web/app/ai-itrade/_components/business-questions/questions.test.mjs', 'apps/web/app/ai-itrade/_components/business-questions/questions.browser.test.mjs'], ['apps/web/app/ai-itrade/_components/business-questions/panel.tsx'], '32组件/原SDK/fence/浏览器替身目标，不冒充实际供应商或页面'),
      step('question-ui-local-strict', ['pnpm', 'exec', 'tsc', '--noEmit', '-p', 'apps/web/app/ai-itrade/_components/business-questions/tsconfig.json'], ['apps/web/app/ai-itrade/_components/business-questions/types.ts'], '组件strict'),
      step('question-ui-owned-lint', ['pnpm', 'exec', 'eslint', 'apps/web/app/ai-itrade/_components/business-questions', '--max-warnings=0'], ['apps/web/app/ai-itrade/_components/business-questions/api.ts'], 'B独立目录lint，实际宿主交M验收')
    ]
  },
  'IT-038-C': {
    title: 'IT-B10-C Admin授权企业概览与报告台账', prerequisites: [environment],
    steps: [
      step('admin-real-owner-and-v1-v2-v3-report-metadata-targets', ['pnpm', '--filter', '@aij/api', 'exec', 'node', '--test', '-r', 'ts-node/register',
        'src/plugins/ai-itrade/admin-ledger/admin-ledger.test.ts', 'src/plugins/ai-itrade/admin-ledger/plugin-routes.test.ts'],
      ['apps/api/src/plugins/ai-itrade/admin-ledger/queries.ts', 'apps/api/src/plugins/ai-itrade/admin-ledger/report-metadata.ts'], '19目标：原SysUser/grant台账、v1-v3来源和固定白名单；SQL替身非PG实测'),
      step('admin-enterprise-counts-and-exact-ledger-target-tests', [process.execPath, '--test',
        'apps/web/app/admin/plugins/ai-itrade/_components/business-ledger/business-ledger.test.mjs',
        'apps/web/app/admin/plugins/ai-itrade/_components/business-overview/business-overview.test.mjs'],
      ['apps/web/app/admin/plugins/ai-itrade/_components/business-overview/admin-enterprise-overview.tsx'], '20目标：功能分开授权目录/服务器total、真实空/null、迟到/身份、指定企业深链和元数据展示'),
      step('admin-full-api-types', ['pnpm', '--filter', '@aij/api', 'typecheck'], ['apps/api/src/plugins/ai-itrade/admin-ledger/admin-ledger.service.ts'], '完整API与测试类型'),
      step('admin-full-web-types', ['pnpm', '--filter', '@aij/web', 'typecheck'], ['apps/web/app/admin/plugins/ai-itrade/_components/business-ledger/types.ts'], '完整Web类型与原宿主兼容'),
      step('admin-owned-lint', ['pnpm', 'exec', 'eslint', 'apps/api/src/plugins/ai-itrade/admin-ledger',
        'apps/web/app/admin/plugins/ai-itrade/_components/business-ledger', 'apps/web/app/admin/plugins/ai-itrade/_components/business-overview', '--max-warnings=0'],
      ['apps/api/src/plugins/ai-itrade/admin-ledger/report-metadata.ts'], 'C实际候选精确范围lint，真实HTTP与两宽由M验收')
    ]
  },
  'IT-020-D': {
    title: 'IT-B10-D 营销文案版本对比与恢复', prerequisites: [environment],
    steps: [
      step('marketing-compare-restore-cas-and-fence-targets', [process.execPath, '--test',
        'apps/web/app/ai-itrade/_components/marketing-result-compare/marketing-result-compare.test.mjs'],
      ['apps/web/app/ai-itrade/_components/marketing-result-compare/state.ts'], '23目标：同记录版本/有界比较、明确恢复为新版本、409/输入保留、旧身份/导出fence；非真实HTTP'),
      step('marketing-compare-local-strict', ['pnpm', 'exec', 'tsc', '--noEmit', '-p', 'apps/web/app/ai-itrade/_components/marketing-result-compare/tsconfig.json'],
        ['apps/web/app/ai-itrade/_components/marketing-result-compare/types.ts'], '独立组件与原API/fence局部strict'),
      step('marketing-compare-owned-lint', ['pnpm', 'exec', 'eslint', 'apps/web/app/ai-itrade/_components/marketing-result-compare', '--max-warnings=0'],
        ['apps/web/app/ai-itrade/_components/marketing-result-compare/response.ts'], 'D精确候选范围lint，真实闭环M验收')
    ]
  }
};
