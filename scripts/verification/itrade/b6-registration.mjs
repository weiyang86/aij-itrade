const effects = { writes: ['.artifacts/'], services: [], testDatabase: false, uniqueWriter: false };
const live = { writes: ['.artifacts/itrade-test/', '.local-data/ai-itrade/test/'], services: ['owned AI-iTrade API:127.0.0.1:4776', 'owned test PostgreSQL:127.0.0.1:55440'], testDatabase: true, uniqueWriter: true };
const environment = { id: 'node-and-pinned-package-manager', command: [process.execPath, 'scripts/verification/itrade/baseline-check.mjs', 'environment'], files: ['package.json', 'pnpm-lock.yaml'], verification: ['Node24、锁定pnpm10、独立安装'], effects };
const step = (id, command, files, verification, actualEffects = effects) => ({ id, kind: 'check', command, files, verification: [verification], effects: actualEffects });
export const b6Registration = {
  'IT-007-A': {
    title: 'IT-B6-A 邮箱业务路径权限门禁与真实操作范围验收', prerequisites: [environment],
    steps: [
      step('business-access-original-owners-and-transaction-targets', ['pnpm', '--filter', '@aij/api', 'exec', 'node', '--test', '-r', 'ts-node/register', 'src/plugins/ai-itrade/business-access/business-access.test.ts'], ['apps/api/src/plugins/ai-itrade/business-access/business-access.service.ts', 'apps/api/src/plugins/ai-itrade/business-access/business-access.test.ts'], '100目标：原会话/邮箱/Workspace/plugin/124复用，三角色/三动作、成功事务审计与失败回滚、锁序、文件安全404；替身不冒充PG'),
      step('business-access-full-api-types', ['pnpm', '--filter', '@aij/api', 'typecheck'], ['apps/api/src/plugins/ai-itrade/ai-itrade-runtime.module.ts'], '完整API源码与测试类型；已复用原认证而不提前构造其环境'),
      step('business-access-scoped-lint', ['pnpm', 'exec', 'eslint', 'apps/api/src/plugins/ai-itrade/business-access', '--max-warnings=0'], ['apps/api/src/plugins/ai-itrade/business-access/index.ts'], '业务门禁目录定向lint')
    ]
  },
  'IT-018-B': {
    title: 'IT-B6-B 营销任务创建保存版本与重登恢复闭环',
    prerequisites: [environment, { id: 'test-database-target', command: [process.execPath, 'scripts/ai-itrade/test-database.mjs', 'check'], files: ['scripts/ai-itrade/test-database.mjs'], verification: ['仅本项目55440实际身份/容器/卷，真实请求与所有写入逐次保护'], effects: live }],
    steps: [
      step('marketing-task-service-targets', ['pnpm', '--filter', '@aij/api', 'exec', 'node', '--test', '-r', 'ts-node/register', 'src/plugins/ai-itrade/marketing-tasks/marketing-tasks.test.ts'], ['apps/api/src/plugins/ai-itrade/marketing-tasks/marketing-tasks.service.ts', 'apps/api/src/plugins/ai-itrade/marketing-tasks/marketing-tasks.dto.ts'], '11目标：严格DTO、原记录过滤/事务SQL、版本409/历史与审计完成后导出'),
      step('marketing-task-client-and-existing-component-targets', [process.execPath, '--test', 'apps/web/app/ai-itrade/_components/marketing-workbench/marketing-workbench.test.mjs', 'apps/web/app/ai-itrade/_components/marketing-workbench/marketing-tasks.test.mjs'], ['apps/web/app/ai-itrade/_components/marketing-workbench/marketing-tasks-state.ts'], '22目标：B5受控组件兼容、真实端口等待/失败/重登恢复/迟到响应/版本隔离'),
      step('business-shared-contracts-build', ['pnpm', '--filter', '@aij/contracts', 'build'], ['packages/contracts/src/ai-itrade.ts'], '共享JSON合同的实际声明生成，sessionKey仅UI重置指纹'),
      step('business-download-side-effect-fence', [process.execPath, '--test', 'apps/web/app/ai-itrade/_host/side-effect-fence.test.mjs'], ['apps/web/app/ai-itrade/_host/side-effect-fence.ts'], '重验/退出/换会话的迟到响应不触发下载，一次性UI receipt，不冒充真实401'),
      step('marketing-task-full-web-types', ['pnpm', '--filter', '@aij/web', 'typecheck'], ['apps/web/app/ai-itrade/_host/business-workspace-host.tsx'], '完整Web类型，原壳与服务端企业输入/真实SDK装配'),
      step('marketing-task-real-persistence-and-rejection-http', [process.execPath, 'scripts/verification/itrade/business-http.mjs', '--execute'], ['scripts/verification/itrade/business-http.mjs'], '66真实HTTP/PG：两企业三角色、实际创建/更新/版本/重登/导出、401/403/409、撤权并发、停用与原审计故障回滚；不以allowed代替写入', live),
      step('marketing-shared-assembly-scoped-lint', ['pnpm', 'exec', 'eslint', 'apps/api/src/plugins/ai-itrade/marketing-tasks', 'apps/web/app/ai-itrade/_components/marketing-workbench', 'apps/web/app/ai-itrade/_host/business-workspace-host.tsx', 'apps/web/app/ai-itrade/marketing/page.tsx', 'apps/api/src/plugins/ai-itrade/ai-itrade-runtime.module.ts', 'apps/api/src/plugins/ai-itrade/ai-itrade-exception.filter.ts', 'apps/api/src/plugins/ai-itrade/enterprise-repository.ts', 'apps/api/src/plugins/ai-itrade/enterprise-service.ts', 'scripts/ai-itrade/business-resources.mjs', 'scripts/verification/itrade/business-http.mjs', 'scripts/verification/itrade/b6-registration.mjs', '--max-warnings=0'], ['scripts/ai-itrade/business-resources.mjs'], '营销候选与共享宿主/权限合成登记/真实验收定向lint')
    ]
  },
  'IT-022-B': {
    title: 'IT-B6-C 企业贸易文档管理与人工复核持久化闭环',
    prerequisites: [environment, { id: 'test-database-target', command: [process.execPath, 'scripts/ai-itrade/test-database.mjs', 'check'], files: ['scripts/ai-itrade/test-database.mjs'], verification: ['仅本项目55440实际身份/容器/卷，每次真实请求和写入前重检'], effects: live }],
    steps: [
      step('trade-document-api-targets', ['pnpm', '--filter', '@aij/api', 'exec', 'node', '--test', '-r', 'ts-node/register', 'src/plugins/ai-itrade/trade-documents/trade-documents.test.ts'], ['apps/api/src/plugins/ai-itrade/trade-documents/trade-documents.service.ts', 'apps/api/src/plugins/ai-itrade/trade-documents/dto.ts'], '11服务/控制器目标：真实owner端口、参数化SQL、范围与不可变版本、409、审计提交前不发bytes'),
      step('trade-document-controlled-and-persistence-targets', [process.execPath, '--test', 'apps/web/app/ai-itrade/_components/trade-workbench/trade-workbench.test.mjs', 'apps/web/app/ai-itrade/_components/trade-workbench/trade-documents.test.mjs'], ['apps/web/app/ai-itrade/_components/trade-workbench/documents-model.ts', 'apps/web/app/ai-itrade/_components/trade-workbench/documents-types.ts'], '原13组件加16持久化目标：等待失败/文件引用重试/版本/真实401清空/operate-only403保留/迟到sink与同会话取消不丢草稿'),
      step('trade-document-full-api-types', ['pnpm', '--filter', '@aij/api', 'typecheck'], ['apps/api/src/plugins/ai-itrade/business-files.ts', 'apps/api/src/plugins/ai-itrade/ai-itrade-runtime.module.ts'], '完整API及测试类型，ModuleRef懒取唯一FileContentService，配置型host不提前构造存储'),
      step('trade-document-full-web-types', ['pnpm', '--filter', '@aij/web', 'typecheck'], ['apps/web/app/ai-itrade/_host/trade-documents-api.ts', 'apps/web/app/ai-itrade/_host/business-workspace-host.tsx'], '完整Web类型，复用SDK Cookie/有界二进制读取、底座上传和独立受控sink'),
      step('trade-document-real-http-pg-and-file-content', [process.execPath, 'scripts/verification/itrade/trade-documents-http.mjs', '--execute'], ['scripts/verification/itrade/trade-documents-http.mjs'], '真实两企业三角色持久化/历史重读/真实PDF关联与字节一致、401/403/409、跨项目/删除/对象缺失/hash损坏、原审计故障回滚且零文件bytes', live),
      step('trade-document-scoped-lint', ['pnpm', 'exec', 'eslint', 'apps/api/src/plugins/ai-itrade/trade-documents', 'apps/api/src/plugins/ai-itrade/business-files.ts', 'apps/api/src/plugins/ai-itrade/ai-itrade-runtime.module.ts', 'apps/api/src/plugins/ai-itrade/enterprise-service.ts', 'apps/web/app/ai-itrade/_components/trade-workbench', 'apps/web/app/ai-itrade/_host/business-workspace-host.tsx', 'apps/web/app/ai-itrade/_host/trade-documents-api.ts', 'apps/web/app/ai-itrade/_host/side-effect-fence.ts', 'apps/web/app/ai-itrade/_host/side-effect-fence.test.mjs', 'apps/web/app/ai-itrade/trade-documents/page.tsx', 'scripts/verification/itrade/trade-documents-http.mjs', 'scripts/verification/itrade/b6-registration.mjs', '--max-warnings=0'], ['apps/web/app/ai-itrade/_host/trade-documents-api.ts'], '文档、唯一文件适配、共享宿主和正式验收定向lint')
    ]
  }
};
