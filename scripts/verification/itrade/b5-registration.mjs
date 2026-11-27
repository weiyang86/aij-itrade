const effects = { writes: ['.artifacts/'], services: [], testDatabase: false, uniqueWriter: false };
const live = { writes: ['.artifacts/itrade-test/', '.local-data/ai-itrade/test/'], services: ['owned AI-iTrade API:127.0.0.1:4776', 'owned local SMTP:127.0.0.1:4777', 'owned test PostgreSQL:127.0.0.1:55440'], testDatabase: true, uniqueWriter: true };
const step = (id, command, files, verification, actualEffects = effects) => ({ id, kind: 'check', command, files, verification: [verification], effects: actualEffects });
export const b5Registration = {
  'IT-006-D': {
    title: 'IT-006-D 本地 SMTP 邮件验证与既有认证链真实闭环',
    prerequisites: [{ id: 'test-database-target', command: [process.execPath, 'scripts/ai-itrade/test-database.mjs', 'check'], files: ['scripts/ai-itrade/test-database.mjs'], verification: ['实际本项目55440库/身份/容器/卷；后续每个HTTP前重验'], effects: live }],
    steps: [
      step('smtp-provider-71-targets', [process.execPath, 'scripts/verification/itrade/smtp-targets.mjs'], ['scripts/verification/itrade/smtp-targets.mjs', 'apps/api/src/plugins/aij-notification/smtp/smtp-notification-provider.test.ts'], '71目标：内容/头注入/环境/凭据/接受不明/超时拒绝；port替身不冒充SMTP'),
      step('smtp-full-api-types', ['pnpm', '--filter', '@aij/api', 'typecheck'], ['apps/api/src/client-auth/client-auth-notification.adapter.ts', 'apps/api/src/client-auth/client-auth.module.ts'], '完整API及测试类型，SecretRef既有owner与认证桥接'),
      step('smtp-scoped-lint', ['pnpm', 'exec', 'eslint', 'apps/api/src/plugins/aij-notification/smtp', 'apps/api/src/client-auth/client-auth-notification.adapter.ts', 'apps/api/src/client-auth/client-auth.module.ts', 'scripts/ai-itrade/test-smtp.mjs', 'scripts/ai-itrade/smtp-resources.mjs', 'scripts/ai-itrade/smtp-receiver-check.mjs', 'scripts/ai-itrade/verify-smtp-auth.mjs', 'scripts/verification/itrade/b5-registration.mjs', 'scripts/verification/itrade/smtp-targets.mjs', '--max-warnings=0'], ['scripts/ai-itrade/test-smtp.mjs'], 'transport/共享桥接/目标保护/真实验收/registry定向lint'),
      step('smtp-reference-repeat-no-grants', [process.execPath, 'scripts/ai-itrade/smtp-resources.mjs', 'apply'], ['scripts/ai-itrade/smtp-resources.mjs'], '最小自有SecretRef登记幂等，不恢复停用、不赋权、不持久化凭据', live),
      step('smtp-actual-receiver-security', [process.execPath, 'scripts/ai-itrade/smtp-receiver-check.mjs'], ['scripts/ai-itrade/smtp-receiver-check.mjs'], '实际AUTH/磁盘收件、错误口令和外部合成域拒绝，无中继', live),
      step('smtp-real-registration-login-reset', [process.execPath, 'scripts/ai-itrade/verify-smtp-auth.mjs', '--execute'], ['scripts/ai-itrade/verify-smtp-auth.mjs'], '真实注册→SMTP收件→一次性验证→登录/me；reset→旧密码/会话/重放拒绝、429及原AuditLog，非公网投递/SMS', live)
    ]
  }
};
