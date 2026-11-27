const effects = { writes: ['.artifacts/'], services: [], testDatabase: false, uniqueWriter: false };
const live = { writes: ['.artifacts/itrade-test/', '.local-data/ai-itrade/test/'], services: ['owned AI-iTrade Web:127.0.0.1:4775', 'owned AI-iTrade API:127.0.0.1:4776', 'owned local SMTP:127.0.0.1:4777', 'owned test PostgreSQL:127.0.0.1:55440', 'owned Orca headless verification page'], testDatabase: true, uniqueWriter: true };
const step = (id, command, files, verification, actualEffects = effects) => ({ id, kind: 'check', command, files, verification: [verification], effects: actualEffects });
const environment = { id: 'node-and-pinned-package-manager', command: [process.execPath, 'scripts/verification/itrade/baseline-check.mjs', 'environment'], files: ['package.json', 'pnpm-lock.yaml', 'scripts/verification/itrade/baseline-check.mjs'], verification: ['Node24与锁定pnpm10，独立安装目录'], effects };
export const b5Registration = {
  'IT-022-A': {
    title: 'IT-022-A AI 贸易文档工作台受控组件与交互验收',
    prerequisites: [environment],
    steps: [
      step('trade-source-controlled-targets', [process.execPath, '--test', 'apps/web/app/ai-itrade/_components/trade-workbench/trade-workbench.test.mjs'], ['apps/web/app/ai-itrade/_components/trade-workbench/trade-workbench.test.mjs', 'apps/web/app/ai-itrade/_components/trade-workbench/model.ts'], '13目标：来源/类型/人工字段绑定、无假OCR、步骤/文件校验/只读/空失败加载及缺API禁用'),
      step('trade-marketing-shared-gallery-full-web-types', ['pnpm', '--filter', '@aij/web', 'typecheck'], ['apps/web/app/ai-itrade/_host/workbench-gallery.tsx', 'apps/web/app/ai-itrade/_components/trade-workbench/trade-workbench.tsx'], '完整Web类型，双组件受控画廊、hash导航和页面内独立草稿'),
      step('trade-shared-gallery-scoped-lint', ['pnpm', 'exec', 'eslint', 'apps/web/app/ai-itrade/_components/trade-workbench', 'apps/web/app/ai-itrade/_host/workbench-gallery.tsx', 'apps/web/app/ai-itrade/_host/client-host.tsx', 'scripts/verification/itrade/b5-registration.mjs', '--max-warnings=0'], ['apps/web/app/ai-itrade/_host/workbench-gallery.tsx'], '贸易组件与总控共享预览接线定向lint，不上传/解析/调用业务API'),
      step('marketing-gallery-no-regression', [process.execPath, '--test', 'apps/web/app/ai-itrade/_components/marketing-workbench/marketing-workbench.test.mjs'], ['apps/web/app/ai-itrade/_components/marketing-workbench/marketing-workbench.test.mjs'], '共享画廊变更后保留营销9目标，受控企业/任务版本隔离/缺API门禁')
    ]
  },
  'IT-018-A': {
    title: 'IT-018-A AI 营销工作台受控组件与交互验收',
    prerequisites: [environment],
    steps: [
      step('marketing-controlled-targets', [process.execPath, '--test', 'apps/web/app/ai-itrade/_components/marketing-workbench/marketing-workbench.test.mjs'], ['apps/web/app/ai-itrade/_components/marketing-workbench/marketing-workbench.test.mjs', 'apps/web/app/ai-itrade/_components/marketing-workbench/model.ts'], '9目标：授权输入、校验、步骤、只读/空失败加载、企业与版本隔离、缺API禁用'),
      step('marketing-full-web-types', ['pnpm', '--filter', '@aij/web', 'typecheck'], ['apps/web/app/ai-itrade/_host/workbench-gallery.tsx', 'apps/web/app/ai-itrade/_host/client-host.tsx'], '完整Web类型与test预览画廊接线；保留真实会话和企业上下文门禁'),
      step('marketing-scoped-lint', ['pnpm', 'exec', 'eslint', 'apps/web/app/ai-itrade/_components/marketing-workbench', 'apps/web/app/ai-itrade/_components/shell/preview-fixture.tsx', 'apps/web/app/ai-itrade/_host/workbench-gallery.tsx', 'apps/web/app/ai-itrade/_host/client-host.tsx', 'scripts/verification/itrade/b5-registration.mjs', '--max-warnings=0'], ['apps/web/app/ai-itrade/_components/marketing-workbench/marketing-workbench.tsx'], '候选与总控test画廊/壳内装配定向lint，无业务路由菜单登记')
    ]
  },
  'IT-010-F': {
    title: 'IT-010-F 客户端个人附件管理与真实文件接口装配',
    prerequisites: [{ id: 'test-database-target', command: [process.execPath, 'scripts/ai-itrade/test-database.mjs', 'check'], files: ['scripts/ai-itrade/test-database.mjs'], verification: ['本项目实际test库/身份/容器/卷，真实请求逐次目标保护'], effects: live }],
    steps: [
      step('personal-files-32-store-targets', [process.execPath, '--test', 'apps/web/app/ai-itrade/_components/personal-files/personal-files.test.mjs'], ['apps/web/app/ai-itrade/_components/personal-files/store.ts', 'apps/web/app/ai-itrade/_components/personal-files/personal-files.test.mjs'], '32目标：上传等待/失败、401/403清空、上下文变更、迟到结果、Blob/分页/文件校验'),
      step('personal-files-full-web-types', ['pnpm', '--filter', '@aij/web', 'typecheck'], ['apps/web/app/ai-itrade/_host/personal-files-api.ts', 'apps/web/app/ai-itrade/_host/personal-files-host.tsx', 'apps/web/app/client/files/page.tsx'], '完整Web类型，复用SDK Cookie/FormData/有界下载与既有基础客户会话'),
      step('personal-files-scoped-lint', ['pnpm', 'exec', 'eslint', 'apps/web/app/ai-itrade/_components/personal-files', 'apps/web/app/ai-itrade/_host/personal-files-api.ts', 'apps/web/app/ai-itrade/_host/personal-files-host.tsx', 'apps/web/app/client/files/page.tsx', 'apps/web/app/components/client-workspaces.tsx', 'scripts/verification/itrade/b5-registration.mjs', '--max-warnings=0'], ['apps/web/app/ai-itrade/_components/personal-files/personal-files-panel.tsx'], '个人组件/基础宿主与最小复用导航装配定向lint'),
      step('personal-files-real-http-and-existing-audit', [process.execPath, 'scripts/ai-itrade/file-reuse/verify-http.mjs', '--execute', '--file-audit'], ['scripts/ai-itrade/file-reuse/verify-http.mjs'], '42真实HTTP：上传查询下载字节一致、匿名401/无权403/跨用户与project404/缺失/媒体/Origin拒绝及原文件审计CID', live)
    ]
  },
  'IT-006-D': {
    title: 'IT-006-D 本地 SMTP 邮件验证与既有认证链真实闭环',
    prerequisites: [{ id: 'test-database-target', command: [process.execPath, 'scripts/ai-itrade/test-database.mjs', 'check'], files: ['scripts/ai-itrade/test-database.mjs'], verification: ['实际本项目55440库/身份/容器/卷；后续每个HTTP前重验'], effects: live }],
    steps: [
      step('smtp-provider-71-targets', [process.execPath, 'scripts/verification/itrade/smtp-targets.mjs'], ['scripts/verification/itrade/smtp-targets.mjs', 'apps/api/src/plugins/aij-notification/smtp/smtp-notification-provider.test.ts'], '71目标：内容/头注入/环境/凭据/接受不明/超时拒绝；port替身不冒充SMTP'),
      step('smtp-full-api-types', ['pnpm', '--filter', '@aij/api', 'typecheck'], ['apps/api/src/client-auth/client-auth-notification.adapter.ts', 'apps/api/src/client-auth/client-auth.module.ts'], '完整API及测试类型，SecretRef既有owner与认证桥接'),
      step('existing-account-pages-full-web-types', ['pnpm', '--filter', '@aij/web', 'typecheck'], ['apps/web/app/components/client-workspaces.tsx'], '复用原密码重置表单，Strict Mode重复Effect不覆盖有效fragment，完整Web类型'),
      step('smtp-scoped-lint', ['pnpm', 'exec', 'eslint', 'apps/api/src/plugins/aij-notification/smtp', 'apps/api/src/client-auth/client-auth-notification.adapter.ts', 'apps/api/src/client-auth/client-auth.module.ts', 'apps/web/app/components/client-workspaces.tsx', 'scripts/ai-itrade/verify-reset-pages.mjs', 'scripts/ai-itrade/test-smtp.mjs', 'scripts/ai-itrade/smtp-resources.mjs', 'scripts/ai-itrade/smtp-receiver-check.mjs', 'scripts/ai-itrade/verify-smtp-auth.mjs', 'scripts/verification/itrade/b5-registration.mjs', 'scripts/verification/itrade/smtp-targets.mjs', '--max-warnings=0'], ['scripts/ai-itrade/test-smtp.mjs'], 'transport/共享桥接/原账号页/目标保护/真实验收/registry定向lint'),
      step('smtp-reference-repeat-no-grants', [process.execPath, 'scripts/ai-itrade/smtp-resources.mjs', 'apply'], ['scripts/ai-itrade/smtp-resources.mjs'], '最小自有SecretRef登记幂等，不恢复停用、不赋权、不持久化凭据', live),
      step('smtp-actual-receiver-security', [process.execPath, 'scripts/ai-itrade/smtp-receiver-check.mjs'], ['scripts/ai-itrade/smtp-receiver-check.mjs'], '实际AUTH/磁盘收件、错误口令和外部合成域拒绝，无中继', live),
      step('smtp-real-registration-login-reset', [process.execPath, 'scripts/ai-itrade/verify-smtp-auth.mjs', '--execute'], ['scripts/ai-itrade/verify-smtp-auth.mjs'], '真实注册→SMTP收件→一次性验证→登录/me；reset→旧密码/会话/重放拒绝、429及原AuditLog，非公网投递/SMS', live),
      step('existing-reset-pages-real-browser-regression', [process.execPath, 'scripts/ai-itrade/verify-reset-pages.mjs', '--execute'], ['scripts/ai-itrade/verify-reset-pages.mjs', 'apps/web/app/components/client-workspaces.tsx'], '7真实页面项：原请求页→实际SMTP→Strict Mode重置页→fragment清除→真实改密→新密码登录→真实会话昵称；只关本验证自有页', live)
    ]
  }
};
