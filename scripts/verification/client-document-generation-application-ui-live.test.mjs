// Actual production Next, original API/PG/runtime and typed Orca UI actions.
// This AF236 test proves desktop/mobile mounting, not AF237's full native matrix.
import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import * as sdk from '../../packages/sdk/dist/index.mjs';
import { createWorkflowRuntimeFixture } from './personal-workflow-runtime-fixture.mjs';
import { prepareW21UiHost } from './w21-ui-host.mjs';
import { w21NativeBrowser } from './w21-native-browser.mjs';

const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
test('AF236 production desktop and390 comparison cancellation explicit draft apply and original save', { timeout: 720000 }, async () => {
  assert.equal(process.env.AIJ_AF236_ROOT_ACCEPTANCE, 'true');
  const artifact = process.env.AIJ_AF236_ROOT_ARTIFACT;
  assert.match(artifact, /W26\/AF236-ui-[A-Za-z0-9]+$/);
  let host, f, browser, failure, phase = 'SETUP';
  const proof = { task: 'AF-236', status: 'RUNNING', cases: [], ownerAcceptance: 'PENDING', nativeMatrix: 'NOT_RUN_AF237' };
  const save = () => writeFile(join(artifact, 'proof.json'), JSON.stringify({ ...proof, phase }, null, 2), { mode: 0o600 });
  try {
    host = await prepareW21UiHost('AF-236', artifact);
    f = await createWorkflowRuntimeFixture('AF-236', { testBrowserOrigin: host.origin });
    host.attach(f.baseUrl.replace(/\/api$/, ''));
    await f.request('PATCH', 'client/ai/personal-agents/' + f.agent.id, { body: { ...f.content, expectedRevision: 1, inputFields: ['source', 'instruction'] } });
    await f.mutateAgent('publish');
    const raw = sdk.createClientApi(() => f.baseUrl);
    const request = (path, options = {}) => raw(path, { ...options, headers: { ...Object.fromEntries(new Headers(options.headers)), cookie: f.cookies[0], origin: host.origin, connection: 'close' } });
    const documents = sdk.createPersonalDocumentsClient(request);
    const body = '# One\nKeep prefix.\n## Two\nReplace only this final chapter.';
    const docs = [];
    for (const suffix of ['desktop', 'mobile390']) docs.push(await documents.create(f.workspace, { code: 'af236-' + suffix, name: 'AF236 ' + suffix, body }));
    const counts = async doc => ({ runs: await f.prisma.aiAgentRun.count(), jobs: await f.prisma.runtimeJob.count(), traces: await f.prisma.aiExecutionTrace.count(), calls: f.state.calls,
      versions: await f.prisma.personalDocumentVersion.count({ where: { documentId: doc.id } }),
      patches: host.traffic.filter(x => x.method === 'PATCH' && x.path === '/api/client/documents/' + doc.id).length,
      posts: host.traffic.filter(x => x.method === 'POST' && x.path === '/api/client/ai/document-generations').length });
    await host.startWeb(); browser = w21NativeBrowser(artifact);
    const account = JSON.parse(await readFile(f.accounts[0].initialPasswordFile, 'utf8')).accounts.find(x => x.id === f.member);
    const click = async (label, selector = 'body') => {
      await browser.action('wait', ['--fn', '[...(document.querySelector(' + JSON.stringify(selector) + ')?.querySelectorAll("button")??[])].filter(b=>!b.disabled&&(b.getAttribute("aria-label")??b.textContent).replace(/\\s/g,"")===' + JSON.stringify(label.replace(/\s/g, '')) + ').length===1']);
      await browser.action('click', ['--element', await browser.ref(label, 'button', selector)]);
    };
    await browser.action('create', ['--url', host.origin + '/client/login', '--split', 'right']);
    await browser.action('switch'); await browser.action('wait', ['--selector', 'input[type="email"]']);
    await browser.fill('邮箱', f.accounts[0].email, true, 'input[type="email"]');
    await browser.fill('密码', account.password, true); await click('登录'); await browser.action('wait', ['--url', '/client/workspaces']);
    for (const [i, doc] of docs.entries()) {
      phase = i ? 'mobile390' : 'desktop'; await save();
      await browser.action('goto', ['--url', host.origin + '/client/documents?workspaceId=' + f.workspace]); await browser.action('switch');
      await browser.action('wait', ['--selector', '[aria-label="个人文档库"]']);
      if (i) {
        // Navigation may replace the embedded surface: measure the real page,
        // rather than trusting a viewport command's requested dimensions.
        await browser.action('viewport', ['--width', '390', '--height', '844', '--scale', '1', '--mobile']);
        await browser.action('wait', ['--fn', 'innerWidth===390&&innerHeight===844']);
        assert.deepEqual(await browser.read('({width:innerWidth,height:innerHeight})'), { width: 390, height: 844 });
      }
      await click('读取文档列表'); await browser.wait(doc.code);
      const ordinal = await browser.read('[...document.querySelectorAll("[aria-label=个人文档库] li")].findIndex(li=>li.textContent.includes(' + JSON.stringify(doc.code) + '))+1');
      assert.ok(ordinal > 0); await click('打开', '[aria-label="个人文档库"] li:nth-child(' + ordinal + ')');
      await click('退出编辑，比较历史'); await click('验证并读取章节目录'); await click('2. Two');
      await browser.action('wait', ['--selector', 'pre[aria-label="当前已保存来源正文"]']);
      if (i) {
        // Explicitly settle the original terminal request before another one.
        // Applying/saving the document must never implicitly acknowledge it.
        await click('按原标识查回元数据'); await browser.wait('已查回原任务元数据');
        await click('重新核验终态并结束原请求'); await browser.wait('原任务安全终态已重新核验并确认');
      }
      const before = await counts(doc), history = await documents.getVersion(f.workspace, doc.id, 1);
      await click('读取自有 Agent'); await browser.action('wait', ['--fn', '[...document.querySelectorAll("[role=combobox]")].some(e=>!e.disabled&&[...document.querySelectorAll("label")].some(l=>l.htmlFor===e.id&&l.textContent==="用于章节生成的 Agent"))']);
      await browser.action('focus', ['--element', await browser.ref('用于章节生成的 Agent', 'combobox')]);
      await browser.action('keypress', ['--key', 'ArrowDown']); await browser.action('keypress', ['--key', 'Enter']);
      await browser.wait('当前自有 Agent 已发布且兼容。');
      await browser.fill('生成指令（最多 2000 个 UTF-16 代码单元）', 'AF236_SYNTHETIC_INSTRUCTION');
      await click('验证来源并预览'); await browser.wait('原模型执行内部估算上限：');
      await click('核对来源与内部估算'); await browser.wait('确认文档章节生成');
      await browser.action('click', ['--element', await browser.ref('我已核对原来源、Agent 与模型版本及内部估算，确认仅提交一次。', 'checkbox')]);
      await click('确认并提交一次'); await browser.wait('已提交一次；结果仅在主动读取并核验当前来源后显示。');
      await f.execute(); await click('按原标识查回元数据'); await browser.wait('已查回原任务元数据');
      await click('读取当前授权结果'); await browser.wait('WORKFLOW_SYNTHETIC_OUTPUT');
      const generated = await counts(doc);
      for (const key of ['runs', 'jobs', 'traces', 'calls', 'posts']) assert.equal(generated[key], before[key] + 1, key);
      assert.equal(generated.patches, before.patches); assert.equal(generated.versions, before.versions);
      await click('按当前结果比较章节替换'); await browser.action('wait', ['--selector', 'pre[aria-label="章节替换后的全文草稿（只读）"]']);
      const expected = '# One\nKeep prefix.\nWORKFLOW_SYNTHETIC_OUTPUT';
      assert.equal(await browser.read('document.querySelector(' + JSON.stringify('pre[aria-label="章节替换后的全文草稿（只读）"]') + ').textContent'), expected);
      await click('核对并确认应用到全文草稿'); await browser.wait('确认应用生成结果到全文草稿');
      assert.equal(await browser.read('document.documentElement.scrollWidth<=innerWidth+1'), true);
      const modal = await browser.read('(()=>{const d=document.querySelector("[role=dialog]"),b=d.querySelector(".ant-modal-body"),f=d.querySelector(".ant-modal-footer");return {width:d.getBoundingClientRect().width,viewport:innerWidth,scroll:getComputedStyle(b).overflowY,footer:!!f,notice:d.textContent.includes("仍需在原编辑器明确保存")};})()');
      if (i) assert.equal(modal.viewport, 390, 'actual mobile layout must remain390 through confirmation');
      assert.ok(modal.width <= modal.viewport); assert.equal(modal.scroll, 'auto'); assert.equal(modal.footer, true); assert.equal(modal.notice, true);
      await browser.shot(phase + '-application-confirmation');
      await click('取消，保留比较'); assert.equal(await browser.read('!!document.querySelector("[role=dialog]")'), false);
      assert.deepEqual(await counts(doc), generated); assert.equal((await documents.get(f.workspace, doc.id)).body, body);
      await click('核对并确认应用到全文草稿'); await browser.wait('确认应用生成结果到全文草稿'); await click('确认应用到草稿');
      await browser.action('wait', ['--selector', 'textarea[aria-label="文档正文"]']);
      assert.equal(await browser.read('document.querySelector("textarea[aria-label=文档正文]").value'), expected);
      assert.equal(await browser.read('!!document.querySelector("[role=dialog]")'), false);
      assert.deepEqual(await counts(doc), generated); assert.equal((await documents.get(f.workspace, doc.id)).revision, 1);
      await click('明确保存'); await browser.wait('已保存。每次实际变更保留一条不可变历史。');
      const saved = await counts(doc); assert.deepEqual(saved, { ...generated, versions: generated.versions + 1, patches: generated.patches + 1 });
      const current = await documents.get(f.workspace, doc.id); assert.equal(current.body, expected); assert.equal(current.revision, 2);
      assert.equal(digest(await documents.getVersion(f.workspace, doc.id, 1)), digest(history));
      await click('明确保存'); await browser.wait('内容未变化，无需保存；未发送写入请求。'); assert.deepEqual(await counts(doc), saved);
      await browser.shot(phase + '-original-saved'); proof.cases.push(phase + '-compare-cancel-draft-explicit-save'); await save();
    }
    proof.status = 'PASS'; await save();
  } catch (error) {
    failure = error; proof.status = 'FAIL';
    if (browser) try { await browser.shot('failure'); } catch { /* retain the original error */ }
    await writeFile(join(artifact, 'failure.json'), JSON.stringify({ phase, message: error.message, stack: String(error.stack).split('\n').slice(0, 9) }, null, 2), { mode: 0o600 });
  } finally {
    const failures = []; for (const close of [() => browser?.close(), () => host?.close()]) try { await close(); } catch { failures.push('UI_HOST'); }
    let resources;
    if (f) try { const closed = await f.close(); resources = Object.fromEntries(['applicationPools', 'ownedSockets', 'providerClosed', 'environmentRestored'].map(k => [k, closed[k]])); assert.equal(resources.applicationPools, 0); assert.equal(resources.ownedSockets, 0); assert.equal(resources.providerClosed, true); assert.equal(resources.environmentRestored, true); } catch { failures.push('FIXTURE'); }
    await writeFile(join(artifact, 'closed.json'), JSON.stringify({ status: failures.length ? 'CLEANUP_FAILED' : 'CLOSED', failures, resources }, null, 2));
    if (failures.length) failure = Error('AF236_MEASURED_CLEANUP_FAILED'); await save();
  }
  if (failure) throw Error('AF236_REAL_FAILED_AT_' + phase + ': ' + artifact);
});
