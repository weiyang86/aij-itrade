const effects = { writes: [".artifacts/"], services: [], testDatabase: false, uniqueWriter: false };
const step = (id, command, verification) => ({ id, kind: "check", command, files: [], verification: [verification], effects });
const api = files => ["pnpm", "--filter", "@aij/api", "exec", "node", "--test", "--test-reporter=dot", "-r", "ts-node/register", ...files];
const web = files => [process.execPath, "--test", "--test-reporter=dot", ...files.map(file => "apps/web/app/" + file)];
const evidence = card => step("real-" + card + "-evidence", [process.execPath, "scripts/verification/itrade/b34-checks.mjs", "evidence", card], "Actual current compiled application HTTP/UI evidence; original owners, no duplicate model submit");
const components = "ai-itrade/_components/";
const prerequisites = [step("pinned-environment", [process.execPath, "scripts/verification/itrade/baseline-check.mjs", "environment"], "Original Node24 and pinned independent dependencies")];

export const b34Registration = {
  "IT-056-A": {
    title: "IT-B34-A 邮箱注册与邮件配置完善", prerequisites, steps: [
      step("mail-and-original-auth", api([
        "src/plugins/ai-itrade/email-settings/email-settings.test.ts", "src/plugins/aij-notification/smtp/configured-smtp.test.ts",
        "src/plugins/aij-notification/smtp/smtp-notification-provider.test.ts", "src/client-auth/client-auth-mail.test.ts",
      ]), "Original configuration CAS/audit and SecretRef, TLS admission, bounded ambiguous delivery and local test safeguards, equivalent account responses"),
      step("mail-configuration-and-account-ui", web([
        "admin/plugins/ai-itrade/_components/plugin-settings/email-settings.test.mjs",
        "admin/plugins/ai-itrade/_components/plugin-settings/plugin-settings.test.mjs", "components/client-account-auth.test.mjs",
      ]), "Existing Admin and auth shell, honest delivery status and configuration lifecycle"), evidence("mail"),
    ],
  },
  "IT-056-B": {
    title: "IT-B34-B 营销流程简化与等待状态修复", prerequisites, steps: [
      step("original-copy-reconciliation", api([
        "src/plugins/ai-itrade/marketing-generation/marketing-generation.test.ts",
        "src/plugins/ai-itrade/marketing-plan-generation/marketing-plan-generation.test.ts",
        "src/plugins/ai-itrade/model-execution/marketing-model.test.ts",
      ]), "Bound successful original Run reconciliation, terminal history, no new execution or budget bypass"),
      step("customer-marketing-workflow", web([
        components + "marketing-workbench/marketing-generation.test.mjs", components + "marketing-workbench/marketing-workbench.test.mjs",
        components + "marketing-workbench/marketing-tasks.test.mjs", components + "marketing-plan/contract.test.mjs",
        components + "marketing-plan-generation/contract.test.mjs", components + "campaign-workbench/campaign-workbench.test.mjs",
        components + "campaign-publication/campaign-publication.test.mjs", components + "campaign-review/campaign-review.test.mjs",
        components + "marketing-result-compare/marketing-result-compare.test.mjs", "ai-itrade/_host/b8-client-modules/campaign-workspace.test.mjs",
      ]), "Bounded same-request refresh and cancellation, concise result actions, source protection and independent publication review"), evidence("marketing"),
    ],
  },
  "IT-056-C": {
    title: "IT-B34-C 贸易文档与PDF处理优化", prerequisites, steps: [
      step("trade-document-pdf-and-model-contracts", api([
        "src/plugins/ai-itrade/trade-pdf-import/trade-pdf-import.test.ts", "src/plugins/ai-itrade/trade-documents/trade-documents.test.ts",
        "src/plugins/ai-itrade/trade-recognition/trade-recognition.test.ts", "src/plugins/ai-itrade/trade-analysis/trade-analysis.test.ts",
        "src/plugins/ai-itrade/model-execution/trade-model.test.ts", "src/plugins/ai-itrade/model-execution/trade-analysis-model.test.ts",
      ]), "UTF16/UTF8 source boundaries and history, original archive/CAS, immutable file/record projection and preserved model context limits"),
      step("trade-input-delete-and-layout", web([
        components + "trade-pdf-import/contract.test.mjs", components + "trade-workbench/trade-documents.test.mjs",
        components + "trade-workbench/trade-workbench.test.mjs", components + "trade-workbench/trade-analysis/analysis.test.mjs",
      ]), "Customer file replacement and confirmed deletion, unchanged source and asynchronous fences"), evidence("trade"),
    ],
  },
  "IT-056-M": {
    title: "IT-B34-M 验收优化集成与真实验证", prerequisites, steps: [
      step("shared-runtime-guards", api([
        "src/plugins/ai-itrade/pdf-knowledge/pdf-parser.test.ts", "src/plugins/ai-itrade/business-access/business-access.test.ts",
        "src/plugins/aij-ai/ai-fixed-agent-input-policy.test.ts", "src/plugins/aij-ai/ai-center-request-limit.test.ts",
      ]), "Real long Unicode PDF, default limits preserved, archive final authorization, fixed server policy and original budget"),
      step("api-types", ["pnpm", "--filter", "@aij/api", "typecheck"], "Complete API and test types"),
      step("web-types", ["pnpm", "--filter", "@aij/web", "typecheck"], "Complete composed Web types"),
      step("target-lint", [process.execPath, "scripts/verification/itrade/b34-checks.mjs", "lint"], "Exact changed/new source, tests and integration scripts"),
      evidence("final"),
    ],
  },
};
