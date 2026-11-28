// Root-only native UI: saved marketing source -> draft/version -> inbox -> logout/login restore.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

assert.deepEqual(process.argv.slice(2), ['--execute']);
const { root, directory, loadTestState, privateJson } = await import('./test-config.mjs');
const { withTestDatabase } = await import('./test-database.mjs');
const { readSyntheticCredentials } = await import('./test-seed.mjs');
const { values } = loadTestState(), credentials = readSyntheticCredentials(), account = credentials.clients[0];
const artifact = resolve(root, '.artifacts/itrade-test/B8-module-pages.json'), statePath = resolve(directory, 'B8-module-ui-state.json');
const checks = [], screenshots = []; let stage = 'preflight', page, state;
const sql = (statement, args = []) => withTestDatabase(db => db.query(statement, args));
const raw = (args, input) => execFileSync('orca', args, { cwd: root, input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'], timeout: 45000, maxBuffer: 3 * 1024 * 1024 });
const cmd = (args, input) => { const result = JSON.parse(raw([...args, '--json'], input)); assert.equal(result.ok, true); return result.result; };
const check = (name, pass) => { stage = name; assert.ok(pass); checks.push({ name, status: 'PASS' }); };
const persist = () => privateJson(statePath, state);
function evaluate(expression) { const result = cmd(['eval', '--page', page, '--expression', expression]).result; return typeof result === 'string' ? JSON.parse(result) : result; }
function wait(kind, value) { cmd(['wait', '--page', page, '--' + kind, value]); }
function ref(role, text, includes = false) {
  const snapshot = cmd(['snapshot', '--page', page, '--interactive']);
  const pair = Object.entries(snapshot.refs).find(([id, value]) => value.role === role && (includes ? value.name.includes(text) : value.name === text)
    && !snapshot.snapshot.split('\n').some(line => line.includes('ref=' + id + ']') && line.includes('[disabled')));
  assert.ok(pair, 'Known enabled control missing'); return '@' + pair[0];
}
async function click(text, includes = false) {
  stage = 'native-control'; wait('fn', '[...document.querySelectorAll("button")].some(b=>!b.disabled&&(b.getAttribute("aria-label")??b.textContent).includes(' + JSON.stringify(text) + '))');
  evaluate('(()=>{[...document.querySelectorAll("button")].find(b=>!b.disabled&&(b.getAttribute("aria-label")??b.textContent).includes(' + JSON.stringify(text) + '))?.scrollIntoView({block:"center",inline:"center"});return true})()');
  await withTestDatabase(async () => {}); return cmd(['click', '--page', page, '--element', ref('button', text, includes)]);
}
async function goto(path) { await withTestDatabase(async () => {}); cmd(['goto', '--page', page, '--url', values.WEB_URL + path]); }
function fill(label, value) { cmd(['fill', '--page', page, '--element', ref('textbox', label), '--value-stdin'], value); }
async function capture(name, selector) {
  for (const width of [1440, 390]) {
    cmd(['viewport', '--page', page, '--width', String(width), '--height', width === 390 ? '844' : '1000', ...(width === 390 ? ['--mobile'] : [])]);
    evaluate('(()=>{document.querySelector(' + JSON.stringify(selector) + ').scrollIntoView({block:"start"});window.scrollBy(0,-70);return true})()');
    check(name + '-no-horizontal-overflow-' + width, evaluate('({width:innerWidth,scroll:document.documentElement.scrollWidth})').scroll <= width);
    if (name === 'campaign-draft') {
      const fields = evaluate('([...document.querySelectorAll("[aria-label=活动草稿编辑] dl dd")].map(d=>({width:d.getBoundingClientRect().width,height:d.getBoundingClientRect().height})))');
      check('campaign-source-metadata-readable-' + width, fields.length === 4
        && fields.every(field => field.width >= (width === 1440 ? 250 : 180) && field.height < 100));
    }
    const image = cmd(['screenshot', '--page', page]); const path = resolve(root, '.artifacts/itrade-test/B8-ui-integration', name + '-' + width + '.png');
    mkdirSync(resolve(path, '..'), { recursive: true }); copyFileSync(image.path, path); screenshots.push({ name, width, path: path.slice(root.length + 1) });
  }
}
async function openCampaign() {
  await goto('/ai-itrade/campaigns'); wait('text', '活动草稿版本管理'); await click(state.marker, true); wait('text', state.campaignId);
}
try {
  await withTestDatabase(async () => {}); assert.equal(values.WEB_URL, 'http://127.0.0.1:4775');
  const trade = JSON.parse(readFileSync(resolve(root, '.artifacts/itrade-test/B8-trade-pages.json'), 'utf8')); assert.equal(trade.status, 'PASS');
  page = trade.page; state = existsSync(statePath) ? JSON.parse(readFileSync(statePath, 'utf8')) : { projectId: credentials.projectId, marker: 'B8 native campaign ' + randomUUID() };
  assert.equal(state.projectId, credentials.projectId); assert.match(state.marker, /^B8 native campaign [a-f0-9-]{36}$/); persist();
  const saved = JSON.parse(readFileSync(resolve(root, '.artifacts/itrade-test/B7-marketing-generation-http.json'), 'utf8')); assert.equal(saved.status, 'PASS');
  const source = saved.generated.find(row => row.member === 0); assert.ok(source);
  const existing = (await sql(`SELECT c.id,c.revision FROM ai_itrade_campaign c JOIN ai_itrade_campaign_version v ON v.campaign_id=c.id AND v.revision=1
    WHERE c.project_id=$1 AND c.created_by_member_id=$2 AND c.synthetic=true AND v.template->>'heading'=$3`, [credentials.projectId, account.id, state.marker])).rows;
  check('unique-native-campaign', existing.length <= 1);
  if (!existing.length) {
    await goto('/ai-itrade/campaigns'); wait('text', '选择服务器文案来源'); await click(source.taskId, true);
    await click(source.generationId, true); wait('fn', '[...document.querySelectorAll("select option")].some(o=>o.value==="1"&&o.textContent.includes("结果 v1"))');
    cmd(['select', '--page', page, '--element', ref('combobox', '服务器已保存结果版本'), '--value', '1']); await click('将此保存版本加入草稿来源');
    const option = evaluate('({value:[...document.querySelectorAll("select")].find(s=>s.parentElement.textContent.includes("已保存的文案结果版本"))?.options[1]?.value})').value;
    assert.ok(option?.includes(source.taskId) && option.includes(source.generationId));
    cmd(['select', '--page', page, '--element', ref('combobox', '已保存的文案结果版本'), '--value', option]);
    fill('标题', state.marker); fill('正文', '原生页面保存的合成活动正文，来源为服务器保存的真实模型文案版本。'); fill('行动文案', '联系合成团队');
    await click('创建活动草稿'); wait('text', '活动版本 1');
    const rows = (await sql(`SELECT c.id,c.source_record_id,c.generation_id,c.result_revision FROM ai_itrade_campaign c JOIN ai_itrade_campaign_version v ON v.campaign_id=c.id AND v.revision=1
      WHERE c.project_id=$1 AND c.created_by_member_id=$2 AND c.synthetic=true AND v.template->>'heading'=$3`, [credentials.projectId, account.id, state.marker])).rows;
    assert.equal(rows.length, 1); assert.equal(rows[0].source_record_id, source.taskId); assert.equal(rows[0].generation_id, source.generationId); assert.equal(rows[0].result_revision, 1);
    state.campaignId = rows[0].id; persist(); check('native-saved-source-and-draft-v1', true);
  } else { state.campaignId = existing[0].id; persist(); await openCampaign(); }
  const head = (await sql('SELECT revision FROM ai_itrade_campaign WHERE id=$1 AND project_id=$2', [state.campaignId, credentials.projectId])).rows[0];
  if (head.revision === 1) { fill('标题', state.marker + ' / v2'); fill('正文', '人工修订第二版合成活动正文；旧版和原生成结果继续保留。'); await click('保存新版本'); wait('text', '活动版本 2'); }
  check('native-version-v2-persisted', (await sql('SELECT revision FROM ai_itrade_campaign WHERE id=$1', [state.campaignId])).rows[0].revision === 2);
  await click('读取历史'); await click('版本 1 · ' + state.marker, true); wait('text', '正在查看不可变历史版本 1');
  check('historical-version-read-only', evaluate('({disabled:[...document.querySelectorAll("button")].find(b=>b.textContent.trim()==="保存新版本")?.disabled})').disabled === true);
  await click('返回当前版本'); await capture('campaign-draft', '[aria-label="活动草稿编辑"]');
  check('review-publish-withdraw-disabled', evaluate('({blocked:["提交审核","发布","撤回"].every(t=>[...document.querySelectorAll("button")].some(b=>b.textContent.trim()===t&&b.disabled))})').blocked);
  await goto('/ai-itrade/notifications'); wait('text', '站内消息'); wait('fn', '!document.querySelector("section[aria-busy=true]")');
  const sourceNotice = (await sql(`SELECT m.id,m.read_at FROM notification_in_app_message m WHERE m.project_id=$1 AND m.recipient_id=$2 AND m.message_id=$3`,
    [credentials.projectId, account.id, 'itrade:recognition-reviewed:' + trade.recognitionId])).rows;
  assert.equal(sourceNotice.length, 1); state.messageId = sourceNotice[0].id; persist();
  await click('任务状态已更新', true);
  if (sourceNotice[0].read_at === null) await click('标为已读');
  await click('刷新'); check('native-inbox-read-persisted', (await sql('SELECT read_at FROM notification_in_app_message WHERE id=$1 AND project_id=$2 AND recipient_id=$3', [state.messageId, credentials.projectId, account.id])).rows[0].read_at !== null);
  await capture('inbox', 'main');
  await click('账号：' + account.nickname, true); await click('切换账号 / 退出登录'); wait('text', '使用 AIJ 账号登录');
  check('native-real-logout', true); await goto('/ai-itrade/login'); fill('邮箱地址', account.email); fill('密码', account.password); await click('登录'); wait('text', account.nickname);
  await openCampaign(); wait('text', '活动版本 2'); check('native-campaign-logout-relogin-recovery', evaluate('({heading:[...document.querySelectorAll("input")].some(i=>i.value===' + JSON.stringify(state.marker + ' / v2') + ')})').heading);
  await goto('/ai-itrade/notifications'); wait('text', '站内消息'); wait('fn', '!document.querySelector("section[aria-busy=true]")');
  check('native-inbox-logout-relogin-recovery', (await sql('SELECT read_at FROM notification_in_app_message WHERE id=$1 AND project_id=$2 AND recipient_id=$3', [state.messageId, credentials.projectId, account.id])).rows[0].read_at !== null);
  await goto('/ai-itrade/trade-documents'); wait('text', '已保存贸易文档'); await click(trade.marker, true); await click('源版本 ', true);
  wait('text', trade.runId); wait('text', '已保存人工复核'); check('native-trade-real-logout-relogin-recovery', true);
  await click('人工复核报告 / 含AI识别来源，未进行风险分析', true); wait('text', trade.reportId);
  const reportPath = resolve(root, '.artifacts/itrade-test/B8-ui-integration/trade-native-report.json');
  await withTestDatabase(async () => {});
  cmd(['download', '--page', page, '--selector', ref('button', '下载选定人工复核报告 JSON'), '--path', reportPath,
    '--expect-url', values.WEB_URL + '/ai-itrade/trade-documents']);
  const downloaded = JSON.parse(readFileSync(reportPath, 'utf8'));
  check('native-authorized-report-download', downloaded.id === trade.reportId && downloaded.snapshot.recognition.traceId === trade.traceId);
  const evidence = { status: 'PASS', page, ...state, checks, screenshots, modelRequests: 0, inboxFullAcceptance: 'PARTIAL_TWO_CROSS_PROJECT_NOT_RUN',
    sourceHead: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, stdio: ['ignore', 'pipe', 'ignore'], encoding: 'utf8' }).trim(), runtimeSnapshot: 'integration-worktree; final clean HEAD recapture required' };
  writeFileSync(artifact, JSON.stringify(evidence, null, 2) + '\n', { mode: 0o600 }); console.log(JSON.stringify({ status: 'PASS', checks: checks.length, campaignId: state.campaignId, messageId: state.messageId, page }));
} catch {
  const evidence = { status: 'FAIL', test: stage, page, checks, screenshots }; writeFileSync(artifact, JSON.stringify(evidence, null, 2) + '\n', { mode: 0o600 }); console.error(JSON.stringify(evidence)); process.exitCode = 1;
}
