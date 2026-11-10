import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { w21NativeBrowser } from './w21-native-browser.mjs';
import { startNativeChrome } from './w22-native-chrome.mjs';
import { productionStateExpression, nativeCleanupObservationExpression } from './generation-application-production-state.mjs';

const hash = value => createHash('sha256').update(typeof value === 'string' || value instanceof Uint8Array ? value : JSON.stringify(value)).digest('hex');
const normalize = text => text.replace(/\s/g, '');
const barrier = async promise => {
  let timer;
  try { return await Promise.race([promise, new Promise((_, no) => { timer = setTimeout(() => no(Error('AF237_REAL_OPERATION_TIMEOUT')), 20000); })]); }
  finally { clearTimeout(timer); }
};

export async function createProductionGenerationDriver({ f, host, documents, exports, artifact }) {
  await mkdir(join(artifact, 'embedded'), { recursive: true });
  const embedded = w21NativeBrowser(join(artifact, 'embedded'));
  let chrome, embeddedCreated = false, native = false, doc, kind, sequence = 0, lastConceal, currentRunId, casScheduled = false, loseNextSave = false;
  let restoreMutation, nativeCursorProbed = false;
  const events = [], fixtureLedger = [], pins = [], account = JSON.parse(await readFile(f.accounts[0].initialPasswordFile, 'utf8')).accounts.find(a => a.id === f.member);
  const persist = () => writeFile(join(artifact, 'driver-ledger.json'), JSON.stringify({ events, fixtureLedger }, null, 2), { mode: 0o600 });
  const read = expression => native ? chrome.read(expression) : embedded.read(expression);
  const wait = expression => native ? chrome.wait(expression) : embedded.action('wait', ['--fn', expression]);
  const state = () => read(productionStateExpression);
  const idle = () => wait('!(' + productionStateExpression + ')?.busy');
  async function reveal(selector) {
    for (let i = 0; i < 14; i++) {
      const bounds = await chrome.read('(()=>{const e=document.querySelector(' + JSON.stringify(selector) + ');if(!e)return null;const r=e.getBoundingClientRect();return {visible:r.top>=0&&r.bottom<=innerHeight,up:r.top<0};})()');
      assert.ok(bounds, 'actual native target must exist'); if (bounds.visible) return;
      const ax = await chrome.native(['get-app-state']);
      const area = ax.snapshot.treeText.split('\n').find(line => /^\s*\d+ 滚动区/.test(line)); assert.ok(area);
      await chrome.native(['scroll', '--element-index', area.trim().split(' ', 1)[0], '--direction', bounds.up ? 'up' : 'down', '--pages', '1']);
    }
    assert.fail('AF237_NATIVE_TARGET_NOT_VISIBLE');
  }
  async function pointer(selector) {
    await reveal(selector); const ax = await chrome.native(['get-app-state']);
    const point = await chrome.read('(()=>{const r=document.querySelector(' + JSON.stringify(selector) + ').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2,h:innerHeight};})()');
    await chrome.native(['click', '--x', String(Math.round(point.x)), '--y', String(Math.round(ax.snapshot.window.height - point.h + point.y))]);
  }
  async function click(label, selector = 'body', optional = false) {
    if (native) await wait('!document.getAnimations().some(a=>a.playState==="running"&&Number.isFinite(a.effect?.getTiming().iterations)&&a.effect?.target instanceof Element&&!!a.effect.target.closest(".ant-modal-root"))');
    const matches = '[...(document.querySelector(' + JSON.stringify(selector) + ')?.querySelectorAll("button")??[])].filter(b=>!b.disabled&&(b.getAttribute("aria-label")??b.textContent).replace(/\\s/g,"")===' + JSON.stringify(normalize(label)) + ')';
    if (optional && await read(matches + '.length') === 0) { events.push({ kind, action: label, result: 'ACTUAL_UI_UNAVAILABLE_REFUSAL' }); await persist(); return false; }
    await wait(matches + '.length===1');
    if (!native) {
      const failurePath = join(artifact, 'embedded', 'failed-click.json');
      const previousFailure = await readFile(failurePath, 'utf8').catch(() => null);
      try { await embedded.action('click', ['--element', await embedded.ref(label, 'button', selector)]); }
      catch (error) {
        const latestFailure = await readFile(failurePath, 'utf8').catch(() => null);
        const refusal = latestFailure && latestFailure !== previousFailure ? JSON.parse(latestFailure) : null;
        if (error.message !== 'Real Orca action failed: click' || refusal?.error?.code !== 'browser_error' || !refusal.error.message.includes('input was not sent')) throw error;
        // The tool explicitly proves no input was delivered. Do not switch on
        // successful actions: focus/visibility changes invalidate original views.
        events.push({ kind, action: 'EXPLICIT_INPUT_NOT_SENT_FOCUS_REFUSAL', label, receiptId: refusal.id }); await persist();
        await embedded.action('switch'); await idle(); await wait(matches + '.length===1');
        await embedded.action('click', ['--element', await embedded.ref(label, 'button', selector)]);
      }
    }
    else {
      // Real keyboard activation after observing the exact enabled DOM button.
      // A pointer preflight intermittently lost the on-screen native window;
      // no successful input is replayed. Follow document order in either
      // direction to avoid tabbing out of the page and causing privacy blur.
      if (label === '明确保存') await idle();
      let focused = false; const focusDeadline = Date.now() + 60000;
      for (let i = 0; i < 80 && Date.now() < focusDeadline; i++) {
        const direction = await read('(()=>{const target=' + matches + '[0],active=document.activeElement;if(!target)return null;if(active===target&&document.hasFocus())return 0;return !active||Boolean(active.compareDocumentPosition(target)&Node.DOCUMENT_POSITION_FOLLOWING)?1:-1;})()');
        if (direction === null) {
          events.push({ kind, action: 'NATIVE_FOCUS_AUTH_SETTLE', label, owner: await state() }); await persist();
          // A real focus revalidation may transiently remove/disable controls.
          // No activation has been sent yet; wait for the original UI to settle.
          await idle(); await wait(matches + '.length===1'); continue;
        }
        if (direction === 0) { focused = true; break; }
        if (direction > 0) await chrome.key('Tab'); else await chrome.hotkey('Shift+Tab');
      }
      assert.equal(focused, true, 'exact original enabled button must own native focus');
      await chrome.key('Return');
    }
    return true;
  }
  async function fill(label, value, selector) {
    if (!native) return embedded.fill(label, value, true, selector);
    await wait('!!document.querySelector(' + JSON.stringify(selector) + ')');
    await reveal(selector);
    if (!await read('document.querySelector(' + JSON.stringify(selector) + ')?.matches("textarea")')) return chrome.fill(label, value, selector, true);
    // Chromium exposes multiline editors with a distinct AX role. Use the
    // already verified W25 semantic value path on a fresh focused AX field.
    await pointer(selector); await wait('document.activeElement===document.querySelector(' + JSON.stringify(selector) + ')&&document.hasFocus()');
    const ax = await chrome.native(['get-app-state', '--query', label]);
    const fields = ax.snapshot.treeText.split('\n').filter(line => /^\s*\d+ /.test(line) && line.includes('settable') && line.includes(label)); assert.equal(fields.length, 1);
    try { await chrome.native(['set-value', '--element-index', fields[0].trim().split(' ', 1)[0], '--value-stdin'], value); }
    catch (error) { if (error.code !== 'verification_failed') throw error; }
    await wait('document.querySelector(' + JSON.stringify(selector) + ')?.value===' + JSON.stringify(value));
    assert.equal(await read('document.querySelector(' + JSON.stringify(selector) + ').value===' + JSON.stringify(value)), true);
  }
  async function login() {
    await fill('邮箱', f.accounts[0].email, 'input[type="email"]'); await fill('密码', account.password, 'input[type="password"]');
    if (native) {
      const binding = await read('(()=>{const e=document.querySelector("form"),k=e&&Object.keys(e).find(k=>k.startsWith("__reactFiber$"));for(let f=k&&e[k],i=0;f&&i<100;f=f.return,i++){const form=f.memoizedProps?.form;if(typeof form?.getFieldValue==="function")return {found:true,identity:form.getFieldValue("identity")===' + JSON.stringify(f.accounts[0].email) + ',password:form.getFieldValue("password")===' + JSON.stringify(account.password) + '};}return {found:false};})()');
      events.push({ kind, action: 'ORIGINAL_LOGIN_FORM_BINDING_VERIFIED_BOOLEANS_ONLY', binding }); await persist();
      assert.deepEqual(binding, { found: true, identity: true, password: true });
    }
    await click('登录'); await wait('location.pathname==="/client/workspaces"');
  }
  async function navigate(path) {
    if (native) {
      await chrome.navigate(path); await chrome.key('Escape'); await chrome.foreground();
    } else { await embedded.action('goto', ['--url', host.origin + path]); await embedded.action('switch'); }
  }
  async function initializeSurface() {
    if (native && !chrome) {
      await mkdir(join(artifact, 'chrome'), { recursive: true });
      chrome = await startNativeChrome({ origin: host.origin, artifact: join(artifact, 'chrome'), disablePasswordManager: true, foregroundInputs: true, traceFocus: true });
      // The owned browser starts on the real login page. Authenticate there
      // before navigating to a protected route; a fast legitimate redirect must
      // not race the address-bar helper's exact target URL observation.
      await wait('location.pathname==="/client/login"'); await login();
    }
    if (!native && !embeddedCreated) { await embedded.action('create', ['--url', host.origin + '/client/login', '--split', 'right']); await embedded.action('switch'); embeddedCreated = true; }
    if (native && await read('location.pathname==="/client/login"')) await login();
    await navigate('/client/documents?workspaceId=' + f.workspace);
    await wait('location.pathname==="/client/login"||!!document.querySelector("[aria-label=个人文档库]")');
    if (await read('location.pathname==="/client/login"')) { await login(); await navigate('/client/documents?workspaceId=' + f.workspace); }
    await wait('!!document.querySelector("[aria-label=个人文档库]")');
    if (native) {
      // Real Next in-page history, allowing native Forward even with an open
      // Modal. It must preserve the JS world and never synthesize a DOM event.
      await pointer('nav[aria-label="文档导航"] a[href="/client/ai"]'); await wait('location.pathname==="/client/ai"');
      await chrome.hotkey('CmdOrCtrl+['); await wait('location.pathname==="/client/documents"');
      await wait('!!document.querySelector("[aria-label=个人文档库]")'); await pointer('h1');
      assert.equal(await read('document.hasFocus()'), true);
    }
  }
  async function openCurrent() {
    await click('读取文档列表'); await idle();
    const rows = '[...document.querySelectorAll("[aria-label=个人文档库] li")]';
    await wait(rows + '.length>0');
    if (native && !nativeCursorProbed && await read('[...document.querySelectorAll("button")].some(b=>!b.disabled&&b.textContent==="下一页文档")')) {
      const before = await read(rows + '.map(e=>e.querySelector(".ant-typography")?.textContent).join("|")');
      await click('下一页文档');
      await wait(rows + '.map(e=>e.querySelector(".ant-typography")?.textContent).join("|")!==' + JSON.stringify(before)); await idle();
      events.push({ kind, action: 'ORIGINAL_DOCUMENT_LIST_NEXT_PAGE', page: 2, surface: 'NATIVE', reason: 'DETERMINISTIC_READONLY_CURSOR_PROBE_BEFORE_OPEN' }); await persist();
      await click('读取文档列表');
      await wait(rows + '.map(e=>e.querySelector(".ant-typography")?.textContent).join("|")===' + JSON.stringify(before)); await idle();
      nativeCursorProbed = true;
    }
    let ordinal = 0;
    // The original owner lists20 rows ordered by UUID, with an existing cursor
    // button. Long real matrices must use that UI instead of assuming page1.
    for (let page = 0; page < 5; page++) {
      ordinal = await read(rows + '.findIndex(e=>e.querySelector(".ant-typography")?.textContent===' + JSON.stringify(doc.code) + ')+1');
      if (ordinal > 0) break;
      const before = await read(rows + '.map(e=>e.querySelector(".ant-typography")?.textContent).join("|")');
      assert.equal(await read('[...document.querySelectorAll("button")].some(b=>!b.disabled&&b.textContent==="下一页文档")'), true, 'original document cursor must expose the fixture');
      await click('下一页文档');
      await wait(rows + '.map(e=>e.querySelector(".ant-typography")?.textContent).join("|")!==' + JSON.stringify(before));
      await idle();
      events.push({ kind, action: 'ORIGINAL_DOCUMENT_LIST_NEXT_PAGE', page: page + 2, surface: native ? 'NATIVE' : 'EMBEDDED' }); await persist();
    }
    assert.ok(ordinal > 0, 'actual fixture must be found through original cursor pages');
    await click('打开', '[aria-label="个人文档库"] li:nth-child(' + ordinal + ')'); await idle();
  }
  async function selectSource() {
    await click('退出编辑，比较历史'); await click('验证并读取章节目录'); await idle();
    await wait('[...document.querySelectorAll("button")].some(e=>!e.disabled&&/^\\d+\\. /.test(e.textContent))');
    const labels = await read('[...document.querySelectorAll("button")].filter(e=>!e.disabled&&/^\\d+\\. /.test(e.textContent)).map(e=>e.textContent)'); assert.ok(labels.length);
    await click(labels.at(-1)); await wait('!!(' + productionStateExpression + ')?.source');
  }
  async function capturePins() {
    const versions = await Promise.all([1, 2].map(revision => documents.getVersion(f.workspace, doc.id, revision)));
    const metadata = [];
    for (const format of ['docx', 'pdf']) metadata.push(await exports.create(f.workspace, { documentId: doc.id, expectedRevision: doc.revision, format }));
    const bytes = await Promise.all(metadata.map(item => exports.download(f.workspace, item)));
    pins.push({ documentId: doc.id, versions: versions.map((v, i) => ({ revision: i + 1, digest: hash(v) })), exports: metadata.map((item, i) => ({ item, metadata: hash(item), bytes: hash(bytes[i].bytes) })) });
  }
  async function verifyPins() {
    const pin = pins.at(-1), history = [], exported = [];
    for (const v of pin.versions) { const value = hash(await documents.getVersion(f.workspace, pin.documentId, v.revision)); assert.equal(value, v.digest); history.push(value); }
    for (const e of pin.exports) { const metadata = hash(await exports.get(f.workspace, e.item.id)), bytes = hash((await exports.download(f.workspace, e.item)).bytes); assert.equal(metadata, e.metadata); assert.equal(bytes, e.bytes); exported.push([metadata, bytes]); }
    return { historyDigest: hash(history), exportsDigest: hash(exported) };
  }
  async function fixtureUpdate(body, reason) {
    const before = await documents.get(f.workspace, doc.id), versions = await f.prisma.personalDocumentVersion.count({ where: { documentId: doc.id } });
    const result = await documents.update(f.workspace, doc.id, { expectedRevision: before.revision, name: before.name, body });
    const afterVersions = await f.prisma.personalDocumentVersion.count({ where: { documentId: doc.id } });
    assert.equal(result.revision, before.revision + 1); assert.equal(afterVersions, versions + 1);
    fixtureLedger.push(Object.freeze({ owner: 'ORIGINAL_PUBLIC_DOCUMENTS_SDK_AND_API_OUTSIDE_UI_RELAY', reason, documentId: doc.id, expectedRevision: before.revision, resultRevision: result.revision, versionDelta: 1 })); await persist(); return result;
  }
  async function observe() {
    const original = await documents.get(f.workspace, doc.id), value = await state() ?? lastConceal?.state;
    assert.ok(value, 'actual original owner state is required');
    if (kind === 'unknown-save') { events.push({ kind, action: 'OBSERVE_ACTUAL_UNKNOWN_SAVE_OWNER', owner: value }); await persist(); }
    return { document: { id: original.id, name: original.name, body: original.body, revision: original.revision },
      view: Object.fromEntries(['comparison', 'confirmation', 'draft', 'privateCleared', 'recovery', 'conflict'].map(k => [k, value[k]])),
      counts: { generationPosts: host.traffic.filter(x => x.method === 'POST' && x.path === '/api/client/ai/document-generations').length,
        documentPatches: host.traffic.filter(x => x.method === 'PATCH' && x.path === '/api/client/documents/' + doc.id).length,
        runs: await f.prisma.aiAgentRun.count(), jobs: await f.prisma.runtimeJob.count(), traces: await f.prisma.aiExecutionTrace.count(), providerCalls: f.state.calls,
        versions: await f.prisma.personalDocumentVersion.count({ where: { documentId: doc.id } }) }, ...await verifyPins() };
  }
  async function prepare(nextKind) {
    if (restoreMutation) { await restoreMutation(); restoreMutation = undefined; }
    kind = nextKind; native = true; // All six groups use one owned native surface with actual, persistent focus.
    lastConceal = undefined; currentRunId = undefined; casScheduled = kind === 'cas-conflict'; loseNextSave = kind === 'lost-save';
    const body = kind === 'same' ? 'WORKFLOW_SYNTHETIC_OUTPUT' : '# One\nPreserved prefix.\n## Two\nOriginal final chapter.';
    doc = await documents.create(f.workspace, { code: 'af237-' + (++sequence), name: 'AF237 synthetic ' + sequence, body: '# Historical\nOriginal older bytes.' });
    doc = await fixtureUpdate(body, 'PREPARE_BASELINE'); await capturePins(); await initializeSurface(); await openCurrent(); await selectSource();
    // A newly mounted journal has not loaded persistent metadata yet. Always
    // explicitly load it; a render-time pending=false is not evidence of absence.
    await click('按原标识查回元数据'); await idle();
    if ((await state()).pendingGeneration) { await click('重新核验终态并结束原请求'); await idle(); }
    const source = (await state()).source; assert.ok(source);
    const before = await observe(); events.push({ action: 'prepare', kind, surface: native ? 'OWNED_NATIVE_CHROME' : 'ORCA_EMBEDDED', documentId: doc.id }); await persist();
    return { document: before.document, section: source, output: 'WORKFLOW_SYNTHETIC_OUTPUT', before };
  }
  async function generate() {
    await click('读取自有 Agent'); await idle();
    await wait('[...document.querySelectorAll("[role=combobox]")].some(e=>!e.disabled&&[...document.querySelectorAll("label")].some(l=>l.htmlFor===e.id&&l.textContent==="用于章节生成的 Agent"))');
    if (!native) { await embedded.action('focus', ['--element', await embedded.ref('用于章节生成的 Agent', 'combobox')]); await embedded.action('keypress', ['--key', 'ArrowDown']); await embedded.action('keypress', ['--key', 'Enter']); }
    else {
      let focused = false;
      for (let i = 0; i < 12; i++) { focused = await read('document.activeElement?.getAttribute("role")==="combobox"&&[...document.querySelectorAll("label")].some(l=>l.htmlFor===document.activeElement.id&&l.textContent==="用于章节生成的 Agent")'); if (focused) break; await chrome.key('Tab'); }
      assert.equal(focused, true); await chrome.key('Down'); await chrome.key('Return');
    }
    await wait('document.body.innerText.includes("当前自有 Agent 已发布且兼容。")');
    const label = '生成指令（最多 2000 个 UTF-16 代码单元）', selector = await read('"#"+CSS.escape([...document.querySelectorAll("label")].find(e=>e.textContent===' + JSON.stringify(label) + ').htmlFor)');
    await fill(label, 'AF237_SYNTHETIC_PRIVATE_INSTRUCTION', selector); await click('验证来源并预览'); await idle(); await click('核对来源与内部估算');
    await wait('!!document.querySelector("[role=dialog]")');
    await idle();
    await wait('document.querySelector("input[type=checkbox]")?.disabled===false&&!document.querySelector("[role=dialog] .ant-btn-loading")&&!(' + productionStateExpression + ')?.busy');
    if (native) {
      let focused = false;
      for (let i = 0; i < 30; i++) { focused = await read('document.activeElement===document.querySelector("input[type=checkbox]")'); if (focused) break; await chrome.key('Tab'); }
      assert.equal(focused, true, 'real consent checkbox must receive native focus');
      await chrome.key('Space'); await wait('document.querySelector("input[type=checkbox]")?.checked===true');
    } else {
      await embedded.action('click', ['--element', await embedded.ref('我已核对原来源、Agent 与模型版本及内部估算，确认仅提交一次。', 'checkbox')]);
      await wait('document.querySelector("input[type=checkbox]")?.checked===true');
    }
    await click('确认并提交一次'); await idle(); await wait('!!(' + productionStateExpression + ')?.runId');
    await f.execute(); await click('按原标识查回元数据'); await idle(); await click('读取当前授权结果'); await idle();
    await wait('!!document.querySelector("pre[aria-label=当前授权生成结果]")'); currentRunId = (await state()).runId; assert.ok(currentRunId);
  }
  async function act(action, settle = true) {
    if (action === 'generate-recover-read') return generate();
    const labels = { compare: '按当前结果比较章节替换', 'request-apply': '核对并确认应用到全文草稿', 'cancel-apply': '取消，保留比较', apply: '确认应用到草稿', save: '明确保存', 'ack-save': '已核对，确认结果' };
    let lostSave;
    if (action === 'save' && loseNextSave) { loseNextSave = false; lostSave = host.lose('PATCH', '/api/client/documents/' + doc.id); }
    if (action === 'load-current') {
      if (lastConceal && native && await read('location.pathname!=="/client/documents"')) { await chrome.hotkey('CmdOrCtrl+['); await wait('location.pathname==="/client/documents"'); await idle(); }
      if (native) {
        await chrome.foreground(); await pointer('h1'); await wait('document.hasFocus()'); await idle();
        events.push({ kind, action: 'REOPEN_CURRENT_ORIGINAL_OWNER_BEFORE_SCOPE_READY', owner: await state() }); await persist();
        await wait('!!(' + productionStateExpression + ')?.verifiedScope&&(' + productionStateExpression + ')?.managerCurrent===true');
        events.push({ kind, action: 'REOPEN_CURRENT_ORIGINAL_OWNER_SCOPE_READY', owner: await state() }); await persist();
      }
      if (kind.startsWith('privacy-')) await click('重新验证访问', 'body', true);
      else if (kind === 'cas-conflict') await click('丢弃草稿，读取当前版本');
      else if (kind === 'lost-save' || kind === 'unknown-save') await click('主动读取当前结果', 'body', true);
      else if (kind === 'unknown-export' || kind === 'unknown-restore') { if (!(await state())?.documentId) await openCurrent(); await click(kind === 'unknown-export' ? '读取已有导出' : '读取前次恢复的当前结果', 'body', true); }
      else await click('重新验证访问', 'body', true);
    } else { assert.ok(labels[action], action); await click(labels[action], 'body', true); }
    if (!settle) return; // the held-response driver owns completion below
    if (lostSave) await barrier(lostSave.committed.promise); await idle();
    if (action === 'apply' && casScheduled && (await state())?.draft) { casScheduled = false; await fixtureUpdate('# Remote winner\nOriginal owner competing update.', 'CAS_COMPETITOR_AFTER_REAL_PARENT_DRAFT_CALLBACK'); }
    events.push({ kind, action, surface: native ? 'NATIVE' : 'EMBEDDED' }); await persist();
  }
  async function holdCurrentReadAndMutate(mutation, action) {
    const hold = host.hold('/api/client/ai/document-generation-runs/' + currentRunId); const operation = act(action, false);
    let originalOwnerObservation;
    try {
      await barrier(hold.entered.promise); await operation;
      if (mutation === 'source') await fixtureUpdate('# Changed source\nOne original owner update.', 'HELD_SOURCE_CHANGE');
      else if (mutation === 'agent') { await f.mutateAgent('unpublish'); restoreMutation = () => f.mutateAgent('publish'); }
      else if (mutation === 'role') { const role = await f.prisma.clientWorkspaceRole.findUniqueOrThrow({ where: { workspaceId_code: { workspaceId: f.workspace, code: 'OWNER' } } }); await f.prisma.clientWorkspaceRole.update({ where: { id: role.id }, data: { code: 'OWNER_AF237' } }); restoreMutation = () => f.prisma.clientWorkspaceRole.update({ where: { id: role.id }, data: { code: role.code } }); }
      else {
        assert.equal(mutation, 'session');
        originalOwnerObservation = native ? chrome.read(nativeCleanupObservationExpression()) : embedded.action('eval', ['--expression', nativeCleanupObservationExpression() + '.then(value=>JSON.stringify(value))']).then(value => JSON.parse(value.result));
        originalOwnerObservation.catch(() => {}); // awaited below after the held original response settles
        // Let the separate Orca CLI read observer enter while the original HTTP
        // reply remains held. Its own nonempty-owner assertion fails closed if
        // it starts too late; this delay never stands in for cleanup evidence.
        await new Promise(resolve => setTimeout(resolve, 1000));
        const session = await f.prisma.clientAuthSession.findFirstOrThrow({ where: { memberId: f.member, status: 'active' }, orderBy: { createdAt: 'desc' } }); await f.auth.logoutCurrent(f.member, session.id);
      }
    } finally { hold.release.resolve(); }
    if (originalOwnerObservation) lastConceal = await originalOwnerObservation; await idle();
    if (mutation === 'session' && native) await wait('location.pathname==="/client/login"');
    events.push({ kind, heldAction: action, mutation, originalReadResponseBarrier: true }); await persist();
  }
  async function makeUnknown(operation) {
    if (operation === 'export') { await click('检查导出可用性', 'body', true); await idle(); const loss = host.lose('POST', '/api/client/document-exports'); await click('生成 Word'); await barrier(loss.committed.promise); }
    else if (operation === 'save') {
      const body = '# Unknown save\nReal committed original update.';
      await click('继续编辑'); await idle(); await fill('文档正文', body, 'textarea[aria-label="文档正文"]');
      const owner = await state(); events.push({ kind, action: 'CHECK_REAL_EDIT_OWNER_BEFORE_SAVE', state: owner }); await persist();
      assert.equal(owner.draft, body, 'original controlled editor must hold the actual native edit before save');
      const loss = host.lose('PATCH', '/api/client/documents/' + doc.id); await click('明确保存');
      try { await barrier(loss.committed.promise); } catch (error) {
        events.push({ kind, action: 'UNKNOWN_SAVE_BARRIER_FAILURE', state: await state(), uiPatchCount: host.traffic.filter(x => x.method === 'PATCH' && x.path === '/api/client/documents/' + doc.id).length }); await persist(); throw error;
      }
    }
    else {
      assert.equal(operation, 'restore'); await click('验证并读取文档历史'); await idle();
      await click('比较文档历史 v1'); await idle(); await click('检查恢复为新版本'); await wait('!!document.querySelector("[role=dialog]")');
      const loss = host.lose('PATCH', '/api/client/documents/' + doc.id); await click('确认创建新版本'); await barrier(loss.committed.promise);
    }
    await idle(); assert.equal((await state()).recovery, true); await persist();
  }
  async function conceal(mode) {
    assert.equal(native, true, 'privacy and unknown conceal must use actual native Chrome');
    const beforeTime = await read('performance.timeOrigin'); const observation = chrome.read(nativeCleanupObservationExpression()); observation.catch(() => {});
    let actual;
    if (mode === 'blur') actual = await chrome.blur('!document.querySelector("pre[aria-label=已保存正文]")&&!document.querySelector("textarea[aria-label=文档正文]")&&!document.querySelector("[role=dialog]")');
    else if (mode === 'hidden') actual = await chrome.hidden('!document.querySelector("pre[aria-label=已保存正文]")&&!document.querySelector("textarea[aria-label=文档正文]")&&!document.querySelector("[role=dialog]")');
    else { assert.equal(mode, 'unmount'); await chrome.hotkey('CmdOrCtrl+]'); await wait('location.pathname==="/client/ai"'); assert.equal(await read('document.hasFocus()'), true); assert.equal(await read('performance.timeOrigin'), beforeTime); actual = { focused: true, path: '/client/ai', sameJsWorld: true }; }
    lastConceal = await observation; assert.equal(lastConceal.state.privateCleared, true); assert.equal(lastConceal.timeOrigin, beforeTime);
    events.push({ kind, mode, actual, originalOwnerRamCleared: true, capturedOwnerState: lastConceal.state }); await idle(); await persist();
  }
  return { prepare, act, observe, holdCurrentReadAndMutate, makeUnknown, conceal,
    async step(name, execute) { events.push({ group: name, event: 'START' }); await persist(); await execute(); events.push({ group: name, event: 'PASS' }); await persist(); },
    async close() { if (restoreMutation) { await restoreMutation(); restoreMutation = undefined; } const failures = []; for (const close of [() => chrome?.close(), () => embeddedCreated && embedded.close()]) try { await close(); } catch { failures.push('BROWSER'); } await persist(); assert.deepEqual(failures, []); }
  };
}
