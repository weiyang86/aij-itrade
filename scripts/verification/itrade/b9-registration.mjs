const effects = { writes: ['.artifacts/'], services: [], testDatabase: false, uniqueWriter: false };
const environment = { id: 'node-and-pinned-package-manager', command: [process.execPath, 'scripts/verification/itrade/baseline-check.mjs', 'environment'],
  files: ['package.json', 'pnpm-lock.yaml'], verification: ['Node24/锁定pnpm，业务独立依赖'], effects };
const step = (id, command, files, description) => ({ id, kind: 'check', command, files, verification: [description], effects });
export const b9Registration = {
  'IT-004-E': {
    title: 'IT-B9-M 模型报告与企业工作台串行集成验收', prerequisites: [environment],
    steps: [
      step('b9-original-model-gate-report-and-analysis-targets', ['pnpm', '--filter', '@aij/api', 'exec', 'node', '--test', '-r', 'ts-node/register',
        'src/plugins/ai-itrade/model-execution/trade-analysis-model.test.ts', 'src/plugins/ai-itrade/model-execution/trade-model.test.ts',
        'src/plugins/ai-itrade/model-execution/marketing-model.test.ts', 'src/plugins/ai-itrade/business-access/business-access.test.ts',
        'src/plugins/ai-itrade/trade-analysis/trade-analysis.test.ts', 'src/plugins/ai-itrade/trade-reports/trade-reports.test.ts',
        'src/plugins/ai-itrade/business-overview/business-overview.test.ts'],
      ['apps/api/src/plugins/ai-itrade/ai-itrade-runtime.module.ts', 'apps/api/src/plugins/ai-itrade/trade-reports/trade-reports.service.ts'],
      '原模型/授权/fixed事件/源版本/人工CAS/原报告v1-v3/审计回滚/六指标范围目标；供应商故障为测试模拟'),
      step('b9-host-fences-and-integrated-components', [process.execPath, '--test',
        'apps/web/app/ai-itrade/_host/side-effect-fence.test.mjs', 'apps/web/app/ai-itrade/_host/b8-client-modules/campaign-workspace.test.mjs',
        'apps/web/app/ai-itrade/_components/campaign-workbench/campaign-workbench.test.mjs',
        'apps/web/app/ai-itrade/_components/business-overview/business-overview.test.mjs',
        'apps/web/app/ai-itrade/_components/trade-workbench/trade-analysis/analysis.test.mjs',
        'apps/web/app/ai-itrade/_components/trade-workbench/trade-reports.test.mjs',
        'apps/web/app/ai-itrade/_components/trade-workbench/trade-documents.test.mjs',
        'apps/web/app/ai-itrade/_components/trade-workbench/recognition.test.mjs',
        'scripts/verification/itrade/b9-modules/contract.test.mjs'],
      ['apps/web/app/ai-itrade/_host/business-workspace-host.tsx'], '原身份/下载fence、深链和组件状态/范围/源投影目标，不把替身当真实联调'),
      step('b9-full-api-types', ['pnpm', '--filter', '@aij/api', 'typecheck'], ['apps/api/prisma/schema.prisma'], '完整API及测试类型'),
      step('b9-full-web-types', ['pnpm', '--filter', '@aij/web', 'typecheck'], ['apps/web/app/ai-itrade/business-overview/page.tsx'], '完整Web类型'),
      step('b9-exact-diff-lint', [process.execPath, 'scripts/verification/itrade/b9-scoped-lint.mjs'], ['scripts/verification/itrade/b9-scoped-lint.mjs'], 'B8基线之后全部实际代码差异与本批新脚本定向lint'),
      step('b9-real-http-native-legacy-and-original-usage-evidence', [process.execPath, 'scripts/verification/itrade/b9-evidence.mjs'],
        ['scripts/verification/itrade/b9-evidence.mjs'], '读取本批实际HTTP/SQL独立复算/拒绝/恢复清理/原审计/两宽原生页/旧字节/真实Run；零新增付费请求')
    ]
  },
  'IT-004-F': {
    title: 'IT-B9-E 双模块真实HTTP与拒绝验收工具', prerequisites: [environment],
    steps: [
      step('b9-zero-inference-http-tool-contract', [process.execPath, '--test', 'scripts/verification/itrade/b9-modules/contract.test.mjs'],
        ['scripts/verification/itrade/b9-modules/main.mjs'], '12目标：纯导入/显式execute/真实引用/CAS/六指标独立复算及精确可恢复故障；非HTTP实测'),
      step('b9-http-tool-scoped-lint', ['pnpm', 'exec', 'eslint', 'scripts/verification/itrade/b9-modules', '--max-warnings=0'],
        ['scripts/verification/itrade/b9-modules/contract.test.mjs'], '工具三文件精确范围lint，root已停止Writer后兼容admissionRequested真实引用标记')
    ]
  },
  'IT-037-A': {
    title: 'IT-B9-D 当前企业业务处理工作台', prerequisites: [environment],
    steps: [
      step('business-overview-ui-window-range-fence-and-real-target-contract', [process.execPath, '--test',
        'apps/web/app/ai-itrade/_components/business-overview/business-overview.test.mjs'],
      ['apps/web/app/ai-itrade/_components/business-overview/business-overview.tsx', 'apps/web/app/ai-itrade/_components/business-overview/model.ts'],
      '18目标：窗口/asOf/分页/null与0/身份迟到及实际C活动双ID安全白名单；纯替身非真实模块'),
      step('business-overview-ui-local-strict', ['pnpm', 'exec', 'tsc', '--noEmit', '-p', 'apps/web/app/ai-itrade/_components/business-overview/tsconfig.json'],
        ['apps/web/app/ai-itrade/_components/business-overview/types.ts'], 'D组件与原SDK/fence实际依赖局部strict'),
      step('business-overview-ui-owned-lint', ['pnpm', 'exec', 'eslint', 'apps/web/app/ai-itrade/_components/business-overview', '--max-warnings=0'],
        ['apps/web/app/ai-itrade/_components/business-overview/api.ts'], '独立工作台/原Ant状态组件的精确范围lint，实际两宽与键盘由M验收')
    ]
  },
  'IT-025-A': {
    title: 'IT-B9-C 企业业务处理指标与明细', prerequisites: [environment],
    steps: [
      step('overview-six-metrics-cohort-and-fixed-window-targets', ['pnpm', '--filter', '@aij/api', 'exec', 'env',
        'TS_NODE_PROJECT=src/plugins/ai-itrade/business-overview/tsconfig.json', 'node', '--test', '-r', 'ts-node/register',
        'src/plugins/ai-itrade/business-overview/business-overview.test.ts'], ['apps/api/src/plugins/ai-itrade/business-overview/business-overview.service.ts'],
        '10目标：六项去重/原文校验、同asOf计数明细、当前范围/父与分派锁、缺表null/真实空0；PG与HTTP仍由M实测'),
      step('overview-local-strict', ['pnpm', 'exec', 'tsc', '--noEmit', '-p', 'apps/api/src/plugins/ai-itrade/business-overview/tsconfig.json'],
        ['apps/api/src/plugins/ai-itrade/business-overview/types.ts'], 'C独立服务及其实际依赖局部strict；总控统一完整API类型'),
      step('overview-owned-lint', ['pnpm', 'exec', 'eslint', 'apps/api/src/plugins/ai-itrade/business-overview', '--max-warnings=0'],
        ['apps/api/src/plugins/ai-itrade/business-overview/cohort.ts'], 'C只读业务范围定向lint')
    ]
  },
  'IT-023-B': {
    title: 'IT-B9-B 贸易分析页面与报告来源适配', prerequisites: [environment],
    steps: [
      step('analysis-ui-saved-source-human-history-and-v1-v2-v3-report-targets', [process.execPath, '--test',
        'apps/web/app/ai-itrade/_components/trade-workbench/trade-analysis/analysis.test.mjs',
        'apps/web/app/ai-itrade/_components/trade-workbench/trade-reports.test.mjs',
        'apps/web/app/ai-itrade/_components/trade-workbench/trade-documents.test.mjs',
        'apps/web/app/ai-itrade/_components/trade-workbench/recognition.test.mjs'],
      ['apps/web/app/ai-itrade/_components/trade-workbench/trade-analysis/panel.tsx', 'apps/api/src/plugins/ai-itrade/trade-reports/analysis-snapshot.ts'],
      '66目标：已保存历史源/人工追加版本/CAS/迟到fence/原识别与文档/v1-v3报告投影，真实联调由M验收'),
      step('analysis-ui-full-web-types', ['pnpm', '--filter', '@aij/web', 'typecheck'],
        ['apps/web/app/ai-itrade/_components/trade-workbench/reports-types.ts'], '完整Web类型及可选analysis配置原宿主兼容'),
      step('analysis-ui-owned-lint', ['pnpm', 'exec', 'eslint', 'apps/web/app/ai-itrade/_components/trade-workbench/trade-analysis',
        'apps/web/app/ai-itrade/_components/trade-workbench/trade-documents-panel.tsx', 'apps/web/app/ai-itrade/_components/trade-workbench/documents-types.ts',
        'apps/web/app/ai-itrade/_components/trade-workbench/reports-source.ts', 'apps/web/app/ai-itrade/_components/trade-workbench/reports-state.ts',
        'apps/web/app/ai-itrade/_components/trade-workbench/reports-types.ts', 'apps/web/app/ai-itrade/_components/trade-workbench/trade-reports-panel.tsx',
        'apps/web/app/ai-itrade/_components/trade-workbench/trade-reports.test.mjs', 'apps/api/src/plugins/ai-itrade/trade-reports/analysis-snapshot.ts', '--max-warnings=0'],
        ['apps/web/app/ai-itrade/_components/trade-workbench/trade-analysis/api.ts'], 'B候选精确范围定向lint，不改全局样式/路由/身份owner')
    ]
  },
  'IT-023-A': {
    title: 'IT-B9-A 贸易分析建议服务与人工版本', prerequisites: [environment],
    steps: [
      step('analysis-source-quote-idempotency-review-cas-and-owner-contract', ['pnpm', '--filter', '@aij/api', 'exec', 'node', '--test', '-r', 'ts-node/register',
        'src/plugins/ai-itrade/trade-analysis/trade-analysis.test.ts'], ['apps/api/src/plugins/ai-itrade/trade-analysis/trade-analysis.service.ts'],
        '20目标：服务器保存历史源/严格引文UTF16/同Run/人工追加CAS/可信原报告投影/输入拒绝/事务回滚，全部替身非真实模型或PG'),
      step('analysis-service-full-api-types', ['pnpm', '--filter', '@aij/api', 'typecheck'],
        ['apps/api/src/plugins/ai-itrade/trade-analysis/types.ts'], '原模块接收完整API类型，真实宿主验收由M完成'),
      step('analysis-service-scoped-lint', ['pnpm', 'exec', 'eslint', 'apps/api/src/plugins/ai-itrade/trade-analysis', '--max-warnings=0'],
        ['apps/api/src/plugins/ai-itrade/trade-analysis/analysis-output.ts'], '新分析服务/Controller/DTO/port及目标测试定向lint')
    ]
  },
  'IT-011-C': {
    title: 'IT-B9-M 模型报告与企业工作台串行集成验收', prerequisites: [environment],
    steps: [
      step('analysis-fixed-agent-and-original-trade-marketing-projections', ['pnpm', '--filter', '@aij/api', 'exec', 'node', '--test', '-r', 'ts-node/register',
        'src/plugins/ai-itrade/model-execution/trade-analysis-model.test.ts', 'src/plugins/ai-itrade/model-execution/trade-model.test.ts',
        'src/plugins/ai-itrade/model-execution/marketing-model.test.ts'],
      ['apps/api/src/plugins/ai-itrade/model-execution/trade-analysis-model.service.ts'],
      '固定analysis Agent/Prompt、原唯一运行/Trace、输入UTF8/总量/字段JSON、unknown不自动再收费、原贸易营销投影回归；全部目标模拟'),
      step('analysis-and-overview-frozen-business-events', ['pnpm', '--filter', '@aij/api', 'exec', 'node', '--test', '-r', 'ts-node/register',
        'src/plugins/ai-itrade/business-access/business-access.test.ts'], ['apps/api/src/plugins/ai-itrade/business-access/business-access.service.ts'],
        '原112目标：新增固定分析准入/提交前execute-read重验及概览collection本人/分派范围，原门禁不回退'),
      step('analysis-model-full-api-types', ['pnpm', '--filter', '@aij/api', 'typecheck'],
        ['apps/api/src/plugins/ai-itrade/model-execution/trade-analysis-model.test.ts'], '初步原模型桥接完整API类型，非业务真实联调通过'),
      step('analysis-model-scoped-lint', ['pnpm', 'exec', 'eslint', 'apps/api/src/plugins/ai-itrade/model-execution/trade-analysis-model.service.ts',
        'apps/api/src/plugins/ai-itrade/model-execution/trade-analysis-model.test.ts', 'apps/api/src/plugins/ai-itrade/business-access/business-access.service.ts',
        'apps/api/src/plugins/ai-itrade/business-access/business-access.test.ts', 'scripts/ai-itrade/b9-model-configuration.mjs',
        'scripts/ai-itrade/b9-test-http.mjs', 'scripts/verification/itrade/b9-registration.mjs', '--max-warnings=0'],
        ['scripts/verification/itrade/b9-registration.mjs'], '本片共享桥接与登记定向lint')
    ]
  }
};
