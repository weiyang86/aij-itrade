import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createB9TestHttp } from './b9-test-http.mjs';

const h = await createB9TestHttp(), enterpriseId = h.fixture.enterprises[0].id;
const action = process.argv[2]; assert.ok(['sources', 'questions'].includes(action));
const samples = [
  { category: 'newspaper', title: '纯合成读报样例 · 出口资料协作', question: 'newspaper export',
    content: '纯合成读报资料，日期2026-11-30；来源编号B13-NEWS-001。newspaper export 记录：合成星港贸易企业准备一批样例出口资料。原文要求先核对产品名称、目的市场、数量和责任人，再由合成运营人员记录缺失资料。该资料仅用于软件测试，不是实时新闻、真实行情或法规依据。' },
  { category: 'industry', title: '纯合成行业动态样例 · 包装标签', question: 'industry packaging',
    content: '纯合成行业资料，日期2026-11-30；来源编号B13-IND-001。industry packaging 记录：合成轻工产品的包装清单包含箱数、单箱重量、语言标签版本和内部负责人。原文未说明目的地实际法规，应把标签适用性和运输要求列为待人工核实事项。本资料不是行业实时数据或任何合规结论。' },
  { category: 'policy', title: '纯合成政策资料样例 · 内部核实清单', question: 'policy verification',
    content: '纯合成政策资料，日期2026-11-30；来源编号B13-POL-001。policy verification 是合成企业的内部资料核实流程：记录资料编号、保存日期、适用业务场景、原文位置和复核人员；遇到缺失依据时标记待核实。原文没有政府文件、真实链接或当前有效法规，不得据此确定合法性或适用性。' },
];
try {
  assert.equal((await (await fetch('http://127.0.0.1:4776/api/ready')).json()).data.status, 'ready');
  await h.login(0);
  const results = [];
  for (const [index, sample] of samples.entries()) {
    const documentCode = 'b13-news-20261130-' + sample.category;
    const existing = (await h.sql(`SELECT id FROM ai_knowledge_document WHERE workspace_id=$1 AND application_code='ai-itrade'
      AND application_scope_id=$2 AND created_by_member_id=$3 AND document_code=$4 AND deleted_at IS NULL`,
    [h.fixture.enterprises[0].workspaceId, enterpriseId, h.actor(0).id, documentCode])).rows;
    assert.ok(existing.length <= 1);
    const base = '/client/plugins/ai-itrade/enterprise-knowledge/documents';
    const document = existing.length ? (await h.client(0, 'news_doc_read_' + index, base + '/' + existing[0].id + '?enterpriseId=' + enterpriseId, 200)).data
      : (await h.client(0, 'news_doc_create_' + index, base, 201, { method: 'POST', body: { enterpriseId, documentCode, title: sample.title, content: sample.content } })).data;
    assert.equal(document.content, sample.content); assert.equal(document.status, 'active');
    const versions = (await h.client(0, 'news_versions_' + index, base + '/' + document.id + '/versions?enterpriseId=' + enterpriseId, 200)).data;
    assert.equal(versions.items[0].revision, 1);
    await h.sql(`INSERT INTO ai_itrade_trade_news_source(source_document_id,source_revision,category,sample_date,project_id,enterprise_id,workspace_id,owner_member_id)
      VALUES($1,1,$2,'2026-11-30',$3,$4,$5,$6) ON CONFLICT(source_document_id,source_revision) DO NOTHING`,
    [document.id, sample.category, h.projectId, enterpriseId, h.fixture.enterprises[0].workspaceId, h.actor(0).id]);
    const registration = (await h.sql('SELECT category,project_id,enterprise_id,workspace_id,owner_member_id FROM ai_itrade_trade_news_source WHERE source_document_id=$1 AND source_revision=1', [document.id])).rows;
    assert.deepEqual(registration, [{ category: sample.category, project_id: h.projectId, enterprise_id: enterpriseId, workspace_id: h.fixture.enterprises[0].workspaceId, owner_member_id: h.actor(0).id }]);
    const result = { category: sample.category, documentId: document.id, revision: 1 };
    if (action === 'questions') {
      execFileSync(process.execPath, ['scripts/ai-itrade/b13-model-configuration.mjs', 'accounting'], { cwd: h.root, stdio: 'pipe' });
      const budget = JSON.parse(readFileSync(resolve(h.root, '.artifacts/itrade-test/B13-model-accounting.json'), 'utf8'));
      assert.ok(budget.nextRequestFits, 'Original model budget does not admit another request');
      let question = (await h.client(0, 'news_real_question_' + index, '/client/plugins/ai-itrade/trade-news/questions', 201, { method: 'POST', body: {
        enterpriseId, sourceDocumentId: document.id, sourceRevision: 1, question: sample.question, idempotencyKey: 'b13-news-evidence-v2-' + sample.category,
      } })).data;
      for (let attempt = 0; ['queued', 'running'].includes(question.question.status) && attempt < 12; attempt++) {
        await new Promise(resolve => setTimeout(resolve, 250));
        question = (await h.client(0, 'news_reconcile_' + index + '_' + attempt,
          '/client/plugins/ai-itrade/trade-news/questions/' + question.question.id + '?enterpriseId=' + enterpriseId, 200)).data;
      }
      assert.equal(question.source.sourceDocumentId, document.id);
      assert.equal(question.question.status, 'answered');
      assert.ok(question.question.citations.length === 1 && question.question.citations[0].documentId === document.id);
      const runs = (await h.sql(`SELECT q.ai_run_id AS "runId",q.trace_id AS "traceId",q.runtime_job_id AS "jobId",r.status AS "runStatus",
        t.prompt_tokens AS "promptTokens",t.completion_tokens AS "completionTokens",t.cost_source AS "supplierCostSource"
        FROM ai_knowledge_question q JOIN ai_agent_run r ON r.id=q.ai_run_id JOIN ai_execution_trace t ON t.id=q.trace_id
        WHERE q.id=$1 AND q.member_id=$2 AND q.application_scope_id=$3 AND r.project_id=$4 AND r.workspace_id=q.workspace_id AND r.member_id=q.member_id AND t.job_id=r.job_id AND t.project_id=r.project_id`,
      [question.question.id, h.actor(0).id, enterpriseId, h.projectId])).rows;
      assert.equal(runs.length, 1); assert.equal(runs[0].runStatus, 'succeeded');
      Object.assign(result, { questionId: question.question.id, ...runs[0] });
      h.persist('B13-news-' + sample.category + '.json', { enterpriseId, question, run: runs[0] });
    }
    results.push(result);
  }
  h.persist('B13-news-fixtures.json', { action, enterpriseId, samples: results, requests: h.requests });
  console.log(JSON.stringify({ status: 'PASS', action, samples: results, realQuestionsVerified: action === 'questions' ? results.length : 0,
    providerRequestCount: 'See original B13-model-accounting.json; idempotent replay does not imply a new provider request' }));
} catch (error) {
  h.persist('B13-news-fixtures-failure.json', { action, requests: h.requests });
  console.error(JSON.stringify({ status: 'FAIL', action, reason: error.code ?? error.message?.split('\n')[0] })); process.exitCode = 1;
}
