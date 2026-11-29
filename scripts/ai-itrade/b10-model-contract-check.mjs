import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
assert.deepEqual(process.argv.slice(2), ['--execute']);
const { withTestDatabase } = await import('./test-database.mjs');
const { root, loadTestState } = await import('./test-config.mjs');
const require = createRequire(resolve(root, 'apps/api/package.json'));
require('ts-node').register({ project: resolve(root, 'apps/api/tsconfig.json'), transpileOnly: true });
const { PrismaClient } = require('@prisma/client'), { HttpException } = require('@nestjs/common');
const { ITradeBusinessQuestionModelService } = require(resolve(root, 'apps/api/src/plugins/ai-itrade/model-execution/business-question-model.service.ts'));
const { questionModelProjection, questionSnapshot } = require(resolve(root, 'apps/api/src/plugins/ai-itrade/business-questions/question-validation.ts'));
const { QUESTIONS } = require(resolve(root, 'apps/api/src/plugins/ai-itrade/business-questions/types.ts'));
await withTestDatabase(async db => {
  const row = (await db.query('SELECT * FROM ai_itrade_business_question ORDER BY created_at LIMIT 1')).rows[0]; assert.ok(row);
  const { values } = loadTestState(), store = new PrismaClient({ datasources: { db: { url: values.TEST_DATABASE_URL } } });
  let reached = false;
  try {
    const driver = { submit: async () => { reached = true; throw new HttpException({ code: 'ADMISSION_REACHED' }, 409); } };
    const service = new ITradeBusinessQuestionModelService(store, driver, { projectId: async () => row.project_id });
    try { await service.submit({ projectId: row.project_id, workspaceId: row.workspace_id, memberId: row.member_id },
      { idempotencyKey: row.idempotency_key, input: { questionId: row.question_id, questionText: QUESTIONS[row.question_id].title,
        snapshotJson: questionModelProjection(questionSnapshot(row.snapshot, row.question_id, row.enterprise_id)) } }); }
    catch (error) { console.log(JSON.stringify({ reachedOriginalAdmission: reached, status: error.getStatus?.(), safeCode: error.getResponse?.().code, providerCalls: 0 })); }
  } finally { await store.$disconnect(); }
});
