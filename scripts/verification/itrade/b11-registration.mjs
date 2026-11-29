const effects = { writes: ['.artifacts/'], services: [], testDatabase: false, uniqueWriter: false };
const database = { writes: ['.artifacts/itrade-test/'], services: ['owned ai-itrade-test PostgreSQL 127.0.0.1:55440'], testDatabase: true, uniqueWriter: true };
const prerequisite = { id: 'node-and-pinned-package-manager', command: [process.execPath, 'scripts/verification/itrade/baseline-check.mjs', 'environment'],
  files: ['package.json', 'pnpm-lock.yaml'], verification: ['Node24、锁定pnpm及独立项目依赖'], effects };
const step = (id, command, files, verification, impact = effects) => ({ id, kind: 'check', command, files, verification: [verification], effects: impact });
const publicPrerequisites = [prerequisite, { id: 'test-database-target', command: [process.execPath, 'scripts/ai-itrade/test-database.mjs', 'check'],
  files: ['scripts/ai-itrade/test-database.mjs'], verification: ['本项目55440身份/容器/卷保护；原owner证据重读'], effects: database }];
const publicationEvidence = () => step('b11-publication-leads-real-http-native-persistence', [process.execPath, 'scripts/verification/itrade/b11-publication-evidence.mjs'],
  ['scripts/verification/itrade/b11-publication-evidence.mjs'], '127真实HTTP、24检查、原生Tab/Enter发布留资跟进/下载/真退出重登、1440/390、原审计回滚及精确清理；复用证据不重复收费或重放写入', database);

const knowledgeEvidence = () => step('b11-knowledge-real-http-and-original-owner', [process.execPath, 'scripts/verification/itrade/b11-knowledge-evidence.mjs'],
  ['scripts/verification/itrade/b11-knowledge-evidence.mjs'], '171真实HTTP及原生第四次问答、Run/Trace/来源/版本/撤权/原7天清理/重登；仅重读证据', database);
const knowledgeTargets = files => step('b11-original-knowledge-targets', ['pnpm', '--filter', '@aij/api', 'exec', 'node', '--test', '-r', 'ts-node/register', ...files],
  files.map(file => 'apps/api/' + file), '原owner/模型/Gate精确目标，模拟与真实证据分开');
const knowledgeUi = () => step('b11-knowledge-component-targets', [process.execPath, '--test', 'apps/web/app/ai-itrade/_components/enterprise-knowledge/enterprise-knowledge.test.mjs'],
  ['apps/web/app/ai-itrade/_components/enterprise-knowledge/model.ts'], '11组件目标含真实pending证据适配/未知结果/身份保护');
const knowledgeApiTests = ['src/plugins/ai-itrade/enterprise-knowledge/enterprise-knowledge.test.ts'];
const knowledgeOwnerTests = ['src/plugins/aij-ai/knowledge-application/owner.test.ts'];
const knowledgeRuntimeTests = ['src/plugins/ai-itrade/enterprise-knowledge-runtime/model.test.ts', 'src/plugins/ai-itrade/enterprise-knowledge-runtime/runtime.test.ts'];
export const b11Registration = {
  'IT-004-K': { title: 'IT-B11-M 营销与资料库共享装配及串行集成验收', prerequisites: publicPrerequisites, steps: [
    publicationEvidence(), knowledgeEvidence(),
    step('b11-final-original-citation-regression', [process.execPath, '--test', 'scripts/verification/knowledge-citations.test.mjs'],
      ['apps/web/app/components/client-knowledge-citation.tsx'], '原通用引用18项离线目标，不连接其他数据库'),
    step('b11-final-service-and-stop-evidence', [process.execPath, 'scripts/verification/itrade/b11-final-evidence.mjs'],
      ['scripts/verification/itrade/b11-final-evidence.mjs'], '19双端冒烟+20真实通用导入/既有模块/停用旧会话回归，8开发Writer退出释放；只重读不重复登录和收费', database),
    step('b11-final-tool-lint', ['pnpm', 'exec', 'eslint', 'scripts/ai-itrade/b11-final-regression.mjs',
      'scripts/verification/itrade/b11-final-evidence.mjs', 'scripts/verification/itrade/b11-registration.mjs', '--max-warnings=0'],
      ['scripts/ai-itrade/b11-final-regression.mjs'], '最终根片精确lint') ] },
  'IT-024-D': { title: 'IT-B11-D 企业资料管理与来源问答装配', prerequisites: publicPrerequisites,
    steps: [knowledgeTargets(knowledgeApiTests), knowledgeUi(), knowledgeEvidence()] },
  'IT-024-E': { title: 'IT-B11-D2 原知识owner企业私有资料与版本桥接', prerequisites: publicPrerequisites,
    steps: [knowledgeTargets(knowledgeOwnerTests), knowledgeEvidence()] },
  'IT-011-D': { title: 'IT-B11-E 企业来源问答原模型三阶段接线', prerequisites: publicPrerequisites,
    steps: [knowledgeTargets(knowledgeRuntimeTests), knowledgeEvidence()] },
  'IT-004-J': { title: 'IT-B11-R 企业资料与来源问答真实验收工具', prerequisites: [prerequisite], steps: [
    step('b11-knowledge-tool-boundaries', [process.execPath, '--test', 'scripts/ai-itrade/b11-knowledge-acceptance/acceptance.test.mjs'],
      ['scripts/ai-itrade/b11-knowledge-acceptance/main.mjs'], '12纯导入/显式执行/有界请求/失败不能PASS目标，不执行真实请求'),
    step('b11-knowledge-tool-lint', ['pnpm', 'exec', 'eslint', 'scripts/ai-itrade/b11-knowledge-acceptance', '--max-warnings=0'],
      ['scripts/ai-itrade/b11-knowledge-acceptance/main.mjs'], '工具精确lint') ] },
  'IT-008-C': { title: 'IT-B11-M3 企业资料原owner与来源问答串行装配', prerequisites: publicPrerequisites, steps: [
    knowledgeTargets(['src/plugins/ai-itrade/business-access/business-access.test.ts', ...knowledgeApiTests, ...knowledgeOwnerTests, ...knowledgeRuntimeTests]), knowledgeUi(),
    step('b11-knowledge-full-api-types', ['pnpm', '--filter', '@aij/api', 'typecheck'], ['apps/api/prisma/schema.prisma'], '完整API及测试类型'),
    step('b11-knowledge-full-web-types', ['pnpm', '--filter', '@aij/web', 'typecheck'], ['apps/web/app/ai-itrade/_host/business-workspace-host.tsx'], '完整Web类型'),
    step('b11-knowledge-schema', ['pnpm', '--filter', '@aij/api', 'prisma:validate'], ['apps/api/prisma/schema.prisma'], 'Schema验证，无私有环境加载'),
    step('b11-knowledge-shared-lint', ['pnpm', 'exec', 'eslint', 'apps/api/src/plugins/ai-itrade/enterprise-knowledge',
      'apps/api/src/plugins/ai-itrade/enterprise-knowledge-runtime', 'apps/api/src/plugins/aij-ai/knowledge-application', 'apps/api/src/plugins/aij-ai/knowledge-import.ts',
      'apps/api/src/plugins/aij-ai/ai-knowledge.service.ts', 'apps/api/src/plugins/aij-ai/ai-evaluation.service.ts', 'apps/api/src/plugins/ai-itrade/business-access',
      'apps/api/src/plugins/ai-itrade/enterprise-knowledge-owner.bridge.ts', 'apps/api/src/plugins/ai-itrade/enterprise-service.ts', 'apps/api/src/plugins/ai-itrade/ai-itrade-runtime.module.ts',
      'apps/web/app/ai-itrade/_components/enterprise-knowledge', 'apps/web/app/ai-itrade/_host/business-workspace-host.tsx', 'apps/web/app/ai-itrade/enterprise-knowledge',
      'apps/web/app/components/client-knowledge-citation.tsx', 'scripts/ai-itrade/b11-knowledge-denials.mjs', 'scripts/ai-itrade/b11-knowledge-model-configuration.mjs',
      'scripts/ai-itrade/b9-test-http.mjs', 'scripts/verification/itrade/b11-registration.mjs', 'scripts/verification/itrade/b11-knowledge-evidence.mjs', '--max-warnings=0'],
      ['scripts/verification/itrade/b11-registration.mjs'], '本片共享及候选精确lint'), knowledgeEvidence() ] },
  'IT-008-B': {
    title: 'IT-B11-M2 审核发布与线索原权限串行装配', prerequisites: publicPrerequisites,
    steps: [
      step('b11-original-gate-public-actors-publication-lead-targets', ['pnpm', '--filter', '@aij/api', 'exec', 'node', '--test', '-r', 'ts-node/register',
        'src/plugins/ai-itrade/business-access/business-access.test.ts', 'src/plugins/ai-itrade/campaign-public-access.test.ts',
        'src/plugins/ai-itrade/campaign-publication/campaign-publication.test.ts', 'src/plugins/ai-itrade/leads/leads.test.ts'],
      ['apps/api/src/plugins/ai-itrade/campaign-public-access.service.ts'], '163原Gate/公开实时主体/原父记录/模块目标；替身与真实证据分开'),
      step('b11-publication-leads-lifecycle-component-targets', [process.execPath, '--test',
        'apps/web/app/ai-itrade/_components/campaign-publication/campaign-publication.test.mjs', 'apps/web/app/ai-itrade/_components/leads/leads.test.mjs'],
      ['apps/web/app/ai-itrade/_components/campaign-publication/state.ts'], '25组件目标，含开发effect replay卡住加载的实测回归及身份/下载fence'),
      step('b11-publication-api-full-types', ['pnpm', '--filter', '@aij/api', 'typecheck'], ['apps/api/prisma/schema.prisma'], '完整API及测试类型'),
      step('b11-publication-web-full-types', ['pnpm', '--filter', '@aij/web', 'typecheck'], ['apps/web/app/ai-itrade/_host/business-workspace-host.tsx'], '完整Web宿主类型'),
      step('b11-publication-schema-validation', ['pnpm', '--filter', '@aij/api', 'prisma:validate'], ['apps/api/prisma/schema.prisma'], '仅编译Schema验证，无私有环境加载或数据库连接'),
      step('b11-publication-shared-and-candidates-exact-lint', ['pnpm', 'exec', 'eslint',
        'apps/api/src/plugins/ai-itrade/business-access', 'apps/api/src/plugins/ai-itrade/campaign-public-access.service.ts', 'apps/api/src/plugins/ai-itrade/campaign-public-access.test.ts',
        'apps/api/src/plugins/ai-itrade/campaign-publication', 'apps/api/src/plugins/ai-itrade/leads', 'apps/api/src/plugins/ai-itrade/ai-itrade-exception.filter.ts',
        'apps/api/src/plugins/ai-itrade/ai-itrade-runtime.module.ts', 'apps/api/src/client-auth/client-auth.service.ts',
        'apps/web/app/ai-itrade/_components/campaign-publication', 'apps/web/app/ai-itrade/_components/leads',
        'apps/web/app/ai-itrade/_host/business-workspace-host.tsx', 'apps/web/app/ai-itrade/public/campaigns',
        'scripts/ai-itrade/b9-test-http.mjs', 'scripts/ai-itrade/b11-publication-denials.mjs', 'scripts/ai-itrade/b11-publication-acceptance',
        'scripts/verification/itrade/b11-registration.mjs', 'scripts/verification/itrade/b11-publication-evidence.mjs', '--max-warnings=0'],
      ['scripts/verification/itrade/b11-registration.mjs'], '本片共享改动及接收B/C/V精确lint'),
      publicationEvidence(),
    ],
  },
  'IT-020-F': {
    title: 'IT-B11-B 审核版本标准活动发布与撤回', prerequisites: publicPrerequisites,
    steps: [step('b11-publication-api-targets', ['pnpm', '--filter', '@aij/api', 'exec', 'node', '--test', '-r', 'ts-node/register', 'src/plugins/ai-itrade/campaign-publication/campaign-publication.test.ts'],
      ['apps/api/src/plugins/ai-itrade/campaign-publication/campaign-publication.service.ts'], '9发布精确批准/版本/同键/公开白名单目标'),
    step('b11-publication-ui-targets', [process.execPath, '--test', 'apps/web/app/ai-itrade/_components/campaign-publication/campaign-publication.test.mjs'],
      ['apps/web/app/ai-itrade/_components/campaign-publication/state.ts'], '10发布交互/当前批准/旧响应/未知结果与effect replay目标'), publicationEvidence()],
  },
  'IT-020-G': {
    title: 'IT-B11-C 活动留资与授权线索跟进导出', prerequisites: publicPrerequisites,
    steps: [step('b11-lead-api-targets', ['pnpm', '--filter', '@aij/api', 'exec', 'node', '--test', '-r', 'ts-node/register', 'src/plugins/ai-itrade/leads/leads.test.ts'],
      ['apps/api/src/plugins/ai-itrade/leads/leads.service.ts'], '16去重/CAS/原父范围/CSV与失败回滚目标'),
    step('b11-lead-ui-targets', [process.execPath, '--test', 'apps/web/app/ai-itrade/_components/leads/leads.test.mjs'],
      ['apps/web/app/ai-itrade/_components/leads/state.ts'], '15真实表单/同意/版本/身份下载保护目标'), publicationEvidence()],
  },
  'IT-004-I': {
    title: 'IT-B11-V 营销发布留资真实验收工具', prerequisites: [prerequisite],
    steps: [step('b11-publication-acceptance-tool-safety', [process.execPath, '--test', 'scripts/ai-itrade/b11-publication-acceptance/safety.test.mjs'],
      ['scripts/ai-itrade/b11-publication-acceptance/main.mjs'], '10纯导入/显式执行/原连接/精确补偿及失败不能PASS工具边界；不触发真实执行'),
    step('b11-publication-acceptance-tool-lint', ['pnpm', 'exec', 'eslint', 'scripts/ai-itrade/b11-publication-acceptance', '--max-warnings=0'],
      ['scripts/ai-itrade/b11-publication-acceptance/main.mjs'], '工具精确lint')],
  },
  'IT-020-E': {
    title: 'IT-B11-A 企业营销版本独立审核闭环', prerequisites: [prerequisite, {
      id: 'test-database-target', command: [process.execPath, 'scripts/ai-itrade/test-database.mjs', 'check'],
      files: ['scripts/ai-itrade/test-database.mjs'], verification: ['本项目55440身份/容器/卷保护'], effects: database,
    }],
    steps: [
      step('b11-review-targets-and-original-transactional-gate', ['pnpm', '--filter', '@aij/api', 'exec', 'node', '--test', '-r', 'ts-node/register',
        'src/plugins/ai-itrade/business-access/business-access.test.ts', 'src/plugins/ai-itrade/campaign-review/campaign-review.test.ts'],
      ['apps/api/src/plugins/ai-itrade/campaign-review/campaign-review.service.ts'], '原Gate及审核目标，替身与真实证据分开'),
      step('b11-review-component-native-form-and-fence-targets', [process.execPath, '--test', 'apps/web/app/ai-itrade/_components/campaign-review/campaign-review.test.mjs'],
        ['apps/web/app/ai-itrade/_components/campaign-review/campaign-review.tsx'], '15组件目标，含同身份自审禁止、拒绝后显式重检与原fence/409/表单'),
      step('b11-review-api-full-types', ['pnpm', '--filter', '@aij/api', 'typecheck'], ['apps/api/prisma/schema.prisma'], '完整API与测试类型'),
      step('b11-review-web-full-types', ['pnpm', '--filter', '@aij/web', 'typecheck'], ['apps/web/app/ai-itrade/_host/business-workspace-host.tsx'], '完整Web及宿主类型'),
      step('b11-review-exact-scope-lint', ['pnpm', 'exec', 'eslint', 'apps/api/src/plugins/ai-itrade/campaign-review',
        'apps/api/src/plugins/ai-itrade/ai-itrade-runtime.module.ts', 'apps/web/app/ai-itrade/_components/campaign-review',
        'apps/web/app/ai-itrade/_host/business-workspace-host.tsx', 'scripts/ai-itrade/b11-review-http.mjs', 'scripts/ai-itrade/b11-review-denials.mjs',
        'scripts/verification/itrade/b11-review-evidence.mjs', '--max-warnings=0'], ['scripts/verification/itrade/b11-review-evidence.mjs'], 'A与root实际集成精确lint'),
      step('b11-review-real-http-pg-and-native-evidence', [process.execPath, 'scripts/verification/itrade/b11-review-evidence.mjs'],
        ['scripts/verification/itrade/b11-review-evidence.mjs', 'apps/api/prisma/migrations/20261129203000_ai_itrade_campaign_review/migration.sql'],
        '49真实HTTP、同身份自审/跨范围/撤权/停用/旧会话、原审计失败真实回滚/PG不可变、原生TabEnter与1440/390；复用证据不重复创建/登录', database),
    ],
  },
  'IT-008-A': {
    title: 'IT-B11-M1 业务审核与知识范围门禁装配', prerequisites: [prerequisite, {
      id: 'test-database-target', command: [process.execPath, 'scripts/ai-itrade/test-database.mjs', 'check'],
      files: ['scripts/ai-itrade/test-database.mjs', 'scripts/ai-itrade/test-config.mjs'],
      verification: ['实际数据库、连接身份、容器与卷归属保护通过后才运行原owner只读检查'], effects: database,
    }],
    steps: [
      step('b11-review-and-knowledge-original-gate-targets', ['pnpm', '--filter', '@aij/api', 'exec', 'node', '--test', '--test-reporter=spec', '-r', 'ts-node/register',
        'src/plugins/ai-itrade/business-access/business-access.test.ts'], ['apps/api/src/plugins/ai-itrade/business-access/business-access.service.ts'],
      '125原Gate目标：显式审核权、原父记录范围、撤权回滚、知识原权限与collection安全；替身不冒充真实模块'),
      step('b11-shared-api-full-types', ['pnpm', '--filter', '@aij/api', 'typecheck'], ['apps/api/src/plugins/ai-itrade/business-access/types.ts'], '完整API与测试类型'),
      step('b11-shared-gate-and-tools-exact-lint', ['pnpm', 'exec', 'eslint', 'apps/api/src/plugins/ai-itrade/business-access',
        'apps/api/src/plugins/ai-itrade/entry-audit.ts', 'scripts/ai-itrade/b11-model-accounting.mjs', 'scripts/ai-itrade/b11-resources.mjs',
        'scripts/verification/itrade/b11-registration.mjs', '--max-warnings=0'], ['scripts/verification/itrade/b11-registration.mjs'], '精确总控本片代码lint'),
      step('b11-target-protected-minimal-synthetic-resource-plan', [process.execPath, 'scripts/ai-itrade/b11-resources.mjs', 'plan'],
        ['scripts/ai-itrade/b11-resources.mjs'], '实际DB/容器/卷核验；只计划精确唯一审核者与原knowledge权限，不写DB或恢复旧授权', database),
      step('b11-original-budget-and-trace-baseline', [process.execPath, 'scripts/ai-itrade/b11-model-accounting.mjs', '--execute'],
        ['scripts/ai-itrade/b11-model-accounting.mjs'], '只读原Run/Trace/Budget，累计24/32及历史预留保留；无新增模型请求', database),
    ],
  },
};
