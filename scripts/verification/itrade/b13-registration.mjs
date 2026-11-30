const effects = { writes: ['.artifacts/'], services: [], testDatabase: false, uniqueWriter: false };
const database = { writes: ['.artifacts/itrade-test/'], services: ['owned ai_itrade_test 127.0.0.1:55440'], testDatabase: true, uniqueWriter: true };
const step = (id, command, files, verification, impact = effects) => ({ id, kind: 'check', command, files, verification: [verification], effects: impact });
const environment = [{ id: 'node-and-pinned-package-manager', command: [process.execPath, 'scripts/verification/itrade/baseline-check.mjs', 'environment'], files: ['package.json', 'pnpm-lock.yaml'], verification: ['Node24/锁定pnpm/独立依赖'], effects }];
export const b13Registration = {
  'IT-004-M': {
    title: 'IT-B13-M 共享装配与串行集成验收', prerequisites: environment, steps: [
      step('b13-shared-full-web-types', ['pnpm', '--filter', '@aij/web', 'typecheck'], ['apps/web/app/ai-itrade/_host/business-workspace-host.tsx'], '共享宿主、原Admin及完整Web类型'),
      step('b13-native-fixes-and-identity-targets', [process.execPath, '--test',
        'apps/web/app/ai-itrade/_components/trade-news/trade-news.test.mjs', 'apps/web/app/ai-itrade/_components/knowledge-sharing/knowledge-sharing.test.mjs',
        'apps/web/app/admin/plugins/ai-itrade/_components/model-operations/model-operations.test.mjs', 'apps/web/app/ai-itrade/_host/side-effect-fence.test.mjs'],
        ['apps/web/app/ai-itrade/_components/knowledge-sharing/panel.tsx'], '实际原生修复后目标、身份/迟到下载fence；此步骤非浏览器'),
      step('b13-host-and-verification-tools-lint', ['pnpm', 'exec', 'eslint', 'apps/web/app/ai-itrade/_host/business-workspace-host.tsx',
        'apps/web/app/ai-itrade/trade-news/page.tsx', 'apps/web/app/ai-itrade/knowledge-sharing/page.tsx',
        'apps/web/app/admin/plugins/ai-itrade/model-operations/page.tsx', 'apps/web/app/components/admin-ai-usage.tsx',
        'scripts/ai-itrade/b13-browser-capture.mjs', 'scripts/ai-itrade/b13-native-login.mjs', 'scripts/ai-itrade/b13-final-http.mjs',
        'scripts/verification/itrade/b13-evidence.mjs', 'scripts/verification/itrade/b13-registration.mjs', '--max-warnings=0'],
        ['scripts/verification/itrade/b13-registration.mjs'], '独立页面宿主、原Admin格式器与原生/只读验收工具精确lint'),
      step('b13-actual-http-model-native-evidence-readback', [process.execPath, 'scripts/verification/itrade/b13-evidence.mjs'],
        ['scripts/verification/itrade/b13-evidence.mjs'], '真实HTTP成功/拒绝/锁与回滚、三类原Run、原生交互和下载证据；只重读不重复收费'),
    ],
  },
  "IT-008-F": {
    title: "IT-B13-A 企业知识共享复核与发布服务", prerequisites: environment, steps: [
      step("b13-sharing-service-targets", ["pnpm", "--filter", "@aij/api", "exec", "node", "--test", "-r", "ts-node/register", "src/plugins/ai-itrade/knowledge-sharing/knowledge-sharing.test.ts"], ["apps/api/src/plugins/ai-itrade/knowledge-sharing/knowledge-sharing.service.ts"], "38 metadata/authority/CAS/rollback/lexical targets; substitutes are not HTTP"),
      step("b13-sharing-service-lint", ["pnpm", "exec", "eslint", "apps/api/src/plugins/ai-itrade/knowledge-sharing", "--max-warnings=0"], ["apps/api/src/plugins/ai-itrade/knowledge-sharing/metadata.repository.ts"], "Scoped lint"),
    ],
  },
  "IT-008-G": {
    title: "IT-B13-B 企业知识共享审核与检索界面", prerequisites: environment, steps: [
      step("b13-sharing-ui-targets", [process.execPath, "--test", "apps/web/app/ai-itrade/_components/knowledge-sharing/knowledge-sharing.test.mjs"], ["apps/web/app/ai-itrade/_components/knowledge-sharing/panel.tsx"], "24 controlled UI/identity/version/CAS/server-pagination targets; not native browser"),
      step("b13-sharing-ui-lint", ["pnpm", "exec", "eslint", "apps/web/app/ai-itrade/_components/knowledge-sharing", "--max-warnings=0"], ["apps/web/app/ai-itrade/_components/knowledge-sharing/api.ts"], "Scoped lint"),
    ],
  },
  'IT-021-A': {
    title: 'IT-B13-C 贸易资讯与有来源问答闭环', prerequisites: environment, steps: [
      step('b13-news-api-port-targets', ['pnpm', '--filter', '@aij/api', 'exec', 'node', '--test', '-r', 'ts-node/register', 'src/plugins/ai-itrade/trade-news/trade-news.test.ts'],
        ['apps/api/src/plugins/ai-itrade/trade-news/trade-news.service.ts'], '九个原owner端口/NFKC回归/严格DTO/白名单与原Gate审计拒绝目标；本步骤非真实接入'),
      step('b13-news-ui-targets', [process.execPath, '--test', 'apps/web/app/ai-itrade/_components/trade-news/trade-news.test.mjs'],
        ['apps/web/app/ai-itrade/_components/trade-news/panel.tsx'], '十一UI受控交互/身份fence/来源/版本/导出目标；非原生页面'),
      step('b13-news-scoped-lint', ['pnpm', 'exec', 'eslint', 'apps/api/src/plugins/ai-itrade/trade-news', 'apps/web/app/ai-itrade/_components/trade-news', '--max-warnings=0'],
        ['apps/api/src/plugins/ai-itrade/trade-news/trade-news.service.ts'], '候选精确lint'),
    ],
  },
  'IT-046-A': {
    title: 'IT-B13-D Admin模型运行与关联审计工作台', prerequisites: environment, steps: [
      step('b13-model-operations-api-targets', ['pnpm', '--filter', '@aij/api', 'exec', 'node', '--test', '-r', 'ts-node/register', 'src/plugins/ai-itrade/admin-model-operations/admin-model-operations.test.ts'],
        ['apps/api/src/plugins/ai-itrade/admin-model-operations/admin-model-operations.service.ts'], '七个原owner强制委派/白名单/严格查询目标；非真实owner'),
      step('b13-model-operations-ui-targets', [process.execPath, '--test', 'apps/web/app/admin/plugins/ai-itrade/_components/model-operations/model-operations.test.mjs'],
        ['apps/web/app/admin/plugins/ai-itrade/_components/model-operations/model-operations.tsx'], '八个原组件组合/拒绝和身份下载fence目标；非真实页面'),
      step('b13-model-operations-scoped-lint', ['pnpm', 'exec', 'eslint', 'apps/api/src/plugins/ai-itrade/admin-model-operations', 'apps/web/app/admin/plugins/ai-itrade/_components/model-operations', '--max-warnings=0'],
        ['apps/api/src/plugins/ai-itrade/admin-model-operations/admin-model-operations.service.ts'], '候选精确lint'),
    ],
  },
  'IT-008-E': {
    title: 'IT-B13-M1 原知识版本与共享门禁装配',
    prerequisites: [
      { id: 'node-and-pinned-package-manager', command: [process.execPath, 'scripts/verification/itrade/baseline-check.mjs', 'environment'],
        files: ['package.json', 'pnpm-lock.yaml'], verification: ['Node24/锁定pnpm/独立依赖'], effects },
      { id: 'test-database-target', command: [process.execPath, 'scripts/ai-itrade/test-database.mjs', 'check'],
        files: ['scripts/ai-itrade/test-database.mjs'], verification: ['实际55440身份/容器/卷归属'], effects: database },
    ],
    steps: [
      step('b13-original-selected-source-owner-and-runtime', ['pnpm', '--filter', '@aij/api', 'exec', 'node', '--test', '-r', 'ts-node/register',
        'src/plugins/aij-ai/knowledge-application/owner.test.ts', 'src/plugins/ai-itrade/enterprise-knowledge-runtime/runtime.test.ts',
        'src/plugins/ai-itrade/business-access/business-access.test.ts', 'src/plugins/ai-itrade/admin-access/admin-business-access.test.ts',
        'src/plugins/ai-itrade/admin-ledger/plugin-routes.test.ts', 'test/b13-owner-boundaries.test.ts'],
        ['apps/api/src/plugins/aij-ai/knowledge-application/owner.ts', 'apps/api/src/plugins/ai-itrade/enterprise-knowledge-runtime/enterprise-knowledge-runtime.service.ts'],
        '原owner准确单源版本/无其他命中泄漏/幂等来源冲突/原保留期与审计回滚/三阶段运行，端口替身不是HTTP或真实模型'),
      step('b13-shared-api-types', ['pnpm', '--filter', '@aij/api', 'typecheck'], ['apps/api/src/plugins/ai-itrade/enterprise-knowledge-owner.bridge.ts'], '完整API及测试类型'),
      step('b13-shared-owner-and-budget-lint', ['pnpm', 'exec', 'eslint',
        'apps/api/src/plugins/aij-ai/knowledge-application/owner.ts', 'apps/api/src/plugins/aij-ai/knowledge-application/owner.test.ts',
        'apps/api/src/plugins/ai-itrade/enterprise-knowledge-owner.bridge.ts', 'apps/api/src/plugins/ai-itrade/enterprise-knowledge-runtime',
        'apps/api/src/plugins/ai-itrade/ai-itrade-runtime.module.ts', 'apps/api/src/plugins/ai-itrade/ai-itrade-plugin.ts',
        'apps/api/src/plugins/ai-itrade/admin-access', 'apps/api/src/plugins/ai-itrade/business-access',
        'apps/api/src/plugins/ai-itrade/admin-model-owner.bridge.ts', 'apps/api/src/plugins/ai-itrade/trade-news-owner.bridge.ts',
        'apps/api/src/plugins/ai-itrade/knowledge-sharing-owner.bridge.ts', 'apps/api/src/plugins/ai-itrade/knowledge-sharing',
        'apps/api/src/plugins/aij-ai/ai-center-administrative-read.ts', 'apps/api/src/plugins/aij-ai/ai-trace-query.service.ts',
        'apps/api/src/client-workspaces/workspace-context.service.ts', 'apps/api/src/plugin-runtime/plugin-manifest.ts',
        'apps/api/src/menus/menu-availability.service.ts', 'apps/api/test/b13-owner-boundaries.test.ts',
        'scripts/ai-itrade/b13-model-configuration.mjs', 'scripts/ai-itrade/b13-resources.mjs', 'scripts/ai-itrade/b13-sharing-http.mjs',
        'scripts/ai-itrade/b13-access-http.mjs', 'scripts/ai-itrade/b13-boundaries-http.mjs', 'scripts/ai-itrade/b13-source-lifecycle-http.mjs',
        'scripts/ai-itrade/b13-navigation.mjs', 'scripts/ai-itrade/b13-trade-news-fixtures.mjs',
        'scripts/verification/itrade/b13-registration.mjs', 'scripts/verification/itrade/registration.mjs', '--max-warnings=0'],
        ['scripts/verification/itrade/b13-registration.mjs'], '原owner、桥接和受控预算工具精确lint'),
      step('b13-original-model-budget-read-plan', [process.execPath, 'scripts/ai-itrade/b13-model-configuration.mjs', 'plan'],
        ['scripts/ai-itrade/b13-model-configuration.mjs'], '只读原预算/历史unknown，按开工实际槽+8且≤44受控方案，原1元及新增0.15元硬限；不发模型', database),
    ],
  },
};
