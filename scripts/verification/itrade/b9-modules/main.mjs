// Import and contract tests are pure. Only explicit execute() loads root's protected helper.
import { createHash, randomUUID } from 'node:crypto';
import { lstatSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import { isDeepStrictEqual } from 'node:util';

export const baseline = '424e898b4b2543122705b0abb841c72a8b245801';
export const overviewSource = 'a1eeff0e33e15abc2ac1c6531c43bd3eb5230617';
export const metricIds = Object.freeze(['marketing-tasks', 'marketing-results', 'trade-documents', 'recognized-documents', 'review-reports', 'campaign-drafts']);
export const required = Object.freeze(['references', 'analysis-contract', 'analysis-idempotence', 'binding-conflict', 'historical-source',
  'review-versions-cas', 'report-v3-idempotence', 'report-legacy-immutable', 'report-authorized-export', 'run-trace-original-audit',
  'overview-recalculation', 'overview-pagination', 'overview-own-assigned', 'anonymous', 'no-permission', 'cross-enterprise', 'cross-user',
  'forged-enterprise', 'strict-dto', 'assignment-revocation', 'inactive-membership', 'revoked-grant',
  'disabled-old-session', 'audit-rollback', 'request-audits', 'no-new-model-requests']);
const types = ['contract', 'packing-list', 'invoice'];
const indexByType = [1, 2, 0];
const prefix = '/client/plugins/ai-itrade';
const analysisPrompt = 'itrade-trade-analysis/v1';
const recognitionPrompt = 'itrade-trade-recognition/v1';
const reportTitle = '贸易分析建议报告 / 待人工核实，不构成合规结论';
export const key = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
const label = value => typeof value === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/.test(value);
const integer = (value, min = 0) => Number.isSafeInteger(value) && value >= min;
const object = value => !!value && typeof value === 'object' && !Array.isArray(value);
export function demand(value) { if (!value) throw new Error('B9_CONTRACT_FAILED'); }
const same = isDeepStrictEqual;
const iso = value => new Date(value).toISOString();
const exact = (value, fields) => object(value) && same(Object.keys(value).sort(), [...fields].sort());
const bounded = (value, max, blank = false) => typeof value === 'string' && value.length <= max && !value.includes('\0') && (blank || !!value.trim());
export function parseArguments(args) {
  const allowed = ['--execute', '--enable-fixture-mutations', '--enable-audit-fault'];
  demand(args.includes('--execute') && new Set(args).size === args.length && args.every(arg => allowed.includes(arg)));
  return { fixtureMutations: args.includes('--enable-fixture-mutations'), auditFault: args.includes('--enable-audit-fault') };
}
export function validateReference(ref, owner, projectId) {
  demand(exact(ref, ['instanceId', 'projectId', 'slots']) && ref.instanceId === owner.instanceId && ref.projectId === projectId);
  demand(Array.isArray(ref.slots) && ref.slots.length === 3);
  for (let i = 0; i < 3; i++) {
    const slot = ref.slots[i];
    const fields = ['type', 'recordId', 'enterpriseId', 'sourceRevision', 'member', 'idempotencyKey', 'analysisId', 'runId', 'traceId', 'reviewRevision', 'reportId'];
    const optional = ['exportMember', 'admissionRequested'].filter(field => Object.hasOwn(slot, field));
    demand(exact(slot, [...fields, ...optional]));
    if (Object.hasOwn(slot, 'admissionRequested')) demand(slot.admissionRequested === true);
    demand(slot.type === types[i] && slot.member === indexByType[i]);
    if (Object.hasOwn(slot, 'exportMember')) demand(slot.exportMember === [1, 0, 0][i]);
    demand(['recordId', 'enterpriseId', 'analysisId', 'runId', 'traceId', 'reportId'].every(field => key(slot[field])));
    demand(integer(slot.sourceRevision, 1) && integer(slot.reviewRevision, 1) && /^[A-Za-z0-9_-]{16,128}$/.test(slot.idempotencyKey));
  }
  for (const field of ['recordId', 'analysisId', 'runId', 'traceId', 'reportId']) demand(new Set(ref.slots.map(s => s[field])).size === 3);
  return ref;
}
// Deliberately reconstruct rows: unknown properties (body, draft, headers, SQL errors, keys) never escape.
export function safeRow(row) {
  demand(label(row.name) && ['PASS', 'FAIL', 'NOT_RUN', 'INCOMPLETE', 'REMOVED', 'CLEANUP_REQUIRED'].includes(row.status));
  const out = { name: row.name, status: row.status };
  for (const field of ['recordId', 'enterpriseId', 'analysisId', 'runId', 'traceId', 'reportId', 'memberId', 'auditId', 'correlationId']) {
    if (row[field] !== undefined) { demand(key(row[field])); out[field] = row[field]; }
  }
  for (const field of ['count', 'revision', 'httpStatus', 'runsBefore', 'runsAfter', 'reservationsBefore', 'reservationsAfter']) {
    if (row[field] !== undefined) { demand(integer(row[field])); out[field] = row[field]; }
  }
  if (row.actor !== undefined) { demand(['a-admin', 'a-operator', 'a-user', 'b-admin', 'b-operator', 'b-user'].includes(row.actor)); out.actor = row.actor; }
  return out;
}
export function resultStatus(checks, temporaryObjects = []) {
  if (checks.some(row => row.status === 'FAIL') || temporaryObjects.some(row => row.status !== 'REMOVED')) return 'FAIL';
  if (checks.some(row => row.status !== 'PASS')) return 'INCOMPLETE';
  return required.every(name => checks.some(row => row.name === name && row.status === 'PASS')) ? 'PASS' : 'INCOMPLETE';
}
export function windowFor(days, asOf) {
  demand([7, 30, 90].includes(days) && typeof asOf === 'string' && iso(asOf) === asOf);
  return { days, asOf, from: iso(Date.parse(asOf) - days * 86400000), to: asOf, timeZone: 'Asia/Shanghai' };
}
export function assertMetadata(data, scope, window) {
  demand(object(data) && data.enterpriseId === scope.enterpriseId && data.synthetic === scope.synthetic
    && data.recordVisibility === (scope.role === 'user' ? 'own-or-assigned' : 'enterprise'));
  for (const field of ['days', 'asOf', 'from', 'to', 'timeZone']) demand(data[field] === window[field]);
}
function quoteValid(item, source, maximum) {
  demand(bounded(item.quote, maximum) && integer(item.occurrence, 1) && item.occurrence <= 100000
    && integer(item.start) && integer(item.end, 1) && item.end === item.start + item.quote.length);
  let offset = -1;
  for (let i = 0; i < item.occurrence; i++) { offset = source.indexOf(item.quote, offset + 1); demand(offset >= 0); }
  demand(offset === item.start && source.slice(item.start, item.end) === item.quote);
}
export function assertSuggestion(suggestion, draft, analysis = true) {
  demand(exact(draft, ['documentType', 'text', 'fields']) && types.includes(draft.documentType) && bounded(draft.text, 100000, true)
    && Array.isArray(draft.fields) && draft.fields.length <= 50);
  const draftIds = new Set();
  for (const field of draft.fields) {
    demand(exact(field, ['id', 'label', 'value', 'provenance']) && key(field.id) && !draftIds.has(field.id)
      && bounded(field.label, 80) && bounded(field.value, 4000) && field.provenance === 'manual'); draftIds.add(field.id);
  }
  const arrayKey = analysis ? 'items' : 'fields';
  demand(exact(suggestion, ['documentType', 'summary', arrayKey]) && suggestion.documentType === draft.documentType
    && bounded(suggestion.summary, analysis ? 1200 : 2000) && Array.isArray(suggestion[arrayKey])
    && suggestion[arrayKey].length >= 1 && suggestion[arrayKey].length <= (analysis ? 6 : 16));
  const ids = new Set();
  for (const item of suggestion[arrayKey]) {
    demand(exact(item, analysis ? ['id', 'kind', 'title', 'detail', 'quote', 'occurrence', 'start', 'end']
      : ['id', 'label', 'value', 'quote', 'occurrence', 'start', 'end']) && key(item.id) && !ids.has(item.id));
    ids.add(item.id);
    if (analysis) demand(['observation', 'data-gap', 'logistics-check'].includes(item.kind) && bounded(item.title, 120) && bounded(item.detail, 500));
    else demand(bounded(item.label, 80) && bounded(item.value, 4000));
    quoteValid(item, draft.text, analysis ? 500 : 4000);
  }
}
export function assertReview(review, suggestion, revision) {
  demand(exact(review, ['revision', 'summary', 'items', 'confirmedBy', 'confirmedAt']) && review.revision === revision
    && bounded(review.summary, 1200, true) && key(review.confirmedBy) && typeof review.confirmedAt === 'string'
    && iso(review.confirmedAt) === review.confirmedAt && Array.isArray(review.items) && review.items.length === suggestion.items.length);
  const ids = new Set();
  for (const item of review.items) {
    demand(exact(item, ['id', 'kind', 'title', 'detail']) && !ids.has(item.id)
      && suggestion.items.some(original => original.id === item.id && original.kind === item.kind)
      && bounded(item.title, 120) && bounded(item.detail, 500)); ids.add(item.id);
  }
}
export function assertAnalysis(data, slot, source) {
  demand(exact(data, ['analysis', 'source', 'suggestion', 'review', 'traceId']));
  const a = data.analysis;
  demand(exact(a, ['id', 'recordId', 'enterpriseId', 'sourceRevision', 'sourceIsCurrent', 'requestedByCurrentMember', 'runId', 'status',
    'promptVersion', 'parseErrorCode', 'reviewRevision', 'createdAt', 'updatedAt']) && exact(data.source, ['revision', 'draft']));
  demand(a.id === slot.analysisId && a.recordId === slot.recordId && a.enterpriseId === slot.enterpriseId
    && a.sourceRevision === slot.sourceRevision && a.runId === slot.runId && a.status === 'succeeded'
    && a.parseErrorCode === null && a.promptVersion === analysisPrompt && data.traceId === slot.traceId
    && data.source.revision === slot.sourceRevision && same(data.source.draft, source.draft)
    && data.source.draft.documentType === slot.type && a.sourceIsCurrent === (source.currentRevision === slot.sourceRevision));
  assertSuggestion(data.suggestion, source.draft); assertReview(data.review, data.suggestion, a.reviewRevision);
}
const newest = (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0);
export function visibleRecords(rows, assignments, scope) {
  return rows.filter(r => r.projectId === scope.projectId && r.enterpriseId === scope.enterpriseId && r.status === 'active'
    && r.synthetic === scope.synthetic && ['marketing-task', 'trade-document'].includes(r.kind)
    && (scope.role !== 'user' || r.ownerMemberId === scope.memberId || assignments.some(a => a.recordId === r.id
      && a.projectId === r.projectId && a.enterpriseId === r.enterpriseId && a.memberId === scope.memberId)));
}
// Independent in-memory oracle: SQL below reads actual rows; it does not copy C's metric SQL or consume API totals.
export function recomputeMetric(id, sources, scope, window) {
  demand(metricIds.includes(id));
  const parents = new Map(visibleRecords(sources.records, sources.assignments, scope).map(row => [row.id, row]));
  const inside = value => Date.parse(value) >= Date.parse(window.from) && Date.parse(value) < Date.parse(window.to);
  const installed = new Set(id.startsWith('marketing') || id === 'campaign-drafts' ? sources.marketingIds : sources.tradeIds);
  const rows = [], seen = new Set();
  function add(row, dedup = row.id) {
    const parent = parents.get(row.recordId);
    if (!parent || !installed.has(parent.id) || !inside(row.createdAt) || seen.has(dedup)) return;
    const kind = id === 'campaign-drafts' ? 'campaign' : parent.kind === 'marketing-task' ? 'marketing' : 'trade';
    if ((kind === 'marketing' || kind === 'campaign') ? parent.kind !== 'marketing-task' : parent.kind !== 'trade-document') return;
    seen.add(dedup); rows.push({ id: row.id, recordId: row.recordId, kind, createdAt: iso(row.createdAt) });
  }
  if (id === 'marketing-tasks' || id === 'trade-documents') for (const p of parents.values()) add({ id: p.id, recordId: p.id, createdAt: p.createdAt });
  if (id === 'marketing-results') for (const v of sources.results) {
    if (v.projectId === scope.projectId && v.enterpriseId === scope.enterpriseId && v.workspaceId === scope.workspaceId
      && v.status === 'succeeded' && v.resultRevision >= v.revision && v.runMatches && v.promptMatches)
      add({ id: v.generationId + ':' + v.revision, recordId: v.recordId, createdAt: v.createdAt });
  }
  if (id === 'review-reports') for (const p of sources.reports) add(p);
  if (id === 'campaign-drafts') for (const c of sources.campaigns) {
    if (c.projectId === scope.projectId && c.enterpriseId === scope.enterpriseId && c.synthetic === scope.synthetic
      && c.status === 'draft' && c.versionMatches) add(c);
  }
  if (id === 'recognized-documents') for (const g of [...sources.recognitions].sort(newest)) {
    if (g.projectId !== scope.projectId || g.enterpriseId !== scope.enterpriseId || g.workspaceId !== scope.workspaceId
      || !g.runMatches || g.runStatus !== 'succeeded' || g.promptVersion !== recognitionPrompt || g.parseErrorCode !== null) continue;
    try { assertSuggestion(g.suggestion, g.sourceDraft, false); } catch { continue; }
    add(g, g.recordId);
  }
  return rows.sort(newest);
}
export function assertPage(data, expected, page, pageSize) {
  demand(exact(data, ['enterpriseId', 'asOf', 'from', 'to', 'timeZone', 'days', 'recordVisibility', 'synthetic', 'metricId', 'items', 'total', 'page', 'pageSize']));
  demand(integer(data.total) && data.total === expected.length && data.page === page && data.pageSize === pageSize && Array.isArray(data.items));
  const wanted = expected.slice((page - 1) * pageSize, page * pageSize);
  demand(data.items.length === wanted.length && new Set(data.items.map(item => item.id)).size === data.items.length);
  for (let i = 0; i < wanted.length; i++) {
    const actual = data.items[i], row = wanted[i];
    demand(exact(actual, ['id', 'recordId', 'kind', 'title', 'createdAt', 'href']) && typeof actual.title === 'string');
    for (const field of ['id', 'recordId', 'kind', 'createdAt']) demand(actual[field] === row[field]);
    const path = row.kind === 'campaign' ? '/ai-itrade/campaigns?campaignId=' + encodeURIComponent(row.id) + '&recordId=' + encodeURIComponent(row.recordId)
      : '/ai-itrade/' + (row.kind === 'marketing' ? 'marketing' : 'trade-documents') + '?recordId=' + encodeURIComponent(row.recordId);
    demand(actual.href === path);
  }
}
export function assertMetric(metric, installed) {
  const definitions = {
    'marketing-tasks': ['ai_itrade_scoped_record.created_at', 'recordId'],
    'marketing-results': ['ai_itrade_marketing_result_version.created_at', 'generationId+revision'],
    'trade-documents': ['ai_itrade_scoped_record.created_at', 'recordId'],
    'recognized-documents': ['ai_itrade_trade_recognition.created_at', 'recordId'],
    'review-reports': ['ai_itrade_trade_document_report.created_at', 'reportId'],
    'campaign-drafts': ['ai_itrade_campaign.created_at', 'campaignId'],
  };
  demand(metricIds.includes(metric.id) && exact(metric, installed ? ['id', 'label', 'value', 'status', 'definition', 'timeField', 'dedupKey']
    : ['id', 'label', 'value', 'status', 'reason', 'definition', 'timeField', 'dedupKey']));
  demand(bounded(metric.label, 120) && bounded(metric.definition, 2000) && metric.timeField === definitions[metric.id][0] && metric.dedupKey === definitions[metric.id][1]);
  demand(installed ? metric.status === 'ready' && integer(metric.value) : metric.status === 'unavailable' && metric.value === null && metric.reason === 'DATA_SOURCE_NOT_INSTALLED');
}

const sourceSql = Object.freeze({
  records: `SELECT id,project_id AS "projectId",enterprise_id AS "enterpriseId",owner_member_id AS "ownerMemberId",kind,status,synthetic,created_at AS "createdAt" FROM ai_itrade_scoped_record WHERE project_id=$1 AND enterprise_id=$2`,
  assignments: `SELECT project_id AS "projectId",enterprise_id AS "enterpriseId",record_id AS "recordId",member_id AS "memberId" FROM ai_itrade_record_assignment WHERE project_id=$1 AND enterprise_id=$2`,
  marketingIds: `SELECT t.record_id AS id FROM ai_itrade_marketing_task t JOIN ai_itrade_scoped_record r ON r.id=t.record_id WHERE r.project_id=$1 AND r.enterprise_id=$2`,
  tradeIds: `SELECT d.record_id AS id FROM ai_itrade_trade_document d JOIN ai_itrade_scoped_record r ON r.id=d.record_id WHERE r.project_id=$1 AND r.enterprise_id=$2`,
  results: `SELECT g.id AS "generationId",g.record_id AS "recordId",g.project_id AS "projectId",g.enterprise_id AS "enterpriseId",g.workspace_id AS "workspaceId",g.status,g.result_revision AS "resultRevision",v.revision,v.created_at AS "createdAt",(g.ai_run_id=v.ai_run_id) AS "runMatches",(g.prompt_version=v.prompt_version) AS "promptMatches" FROM ai_itrade_marketing_generation g JOIN ai_itrade_marketing_result_version v ON v.generation_id=g.id WHERE g.project_id=$1 AND g.enterprise_id=$2`,
  reports: `SELECT p.id,p.record_id AS "recordId",p.created_at AS "createdAt" FROM ai_itrade_trade_document_report p JOIN ai_itrade_scoped_record r ON r.id=p.record_id WHERE r.project_id=$1 AND r.enterprise_id=$2`,
  campaigns: `SELECT c.id,c.source_record_id AS "recordId",c.project_id AS "projectId",c.enterprise_id AS "enterpriseId",c.synthetic,c.status,c.created_at AS "createdAt",EXISTS(SELECT 1 FROM ai_itrade_campaign_version v WHERE v.campaign_id=c.id AND v.revision=c.revision) AS "versionMatches" FROM ai_itrade_campaign c WHERE c.project_id=$1 AND c.enterprise_id=$2`,
  recognitions: `SELECT g.id,g.record_id AS "recordId",g.project_id AS "projectId",g.enterprise_id AS "enterpriseId",g.workspace_id AS "workspaceId",g.prompt_version AS "promptVersion",g.parse_error_code AS "parseErrorCode",g.created_at AS "createdAt",g.suggestion,v.draft AS "sourceDraft",ar.status AS "runStatus",(ar.project_id=g.project_id AND ar.workspace_id=g.workspace_id AND ar.member_id=g.requester_member_id AND ar.agent_code='itrade-trade-recognition-v1') AS "runMatches" FROM ai_itrade_trade_recognition g JOIN ai_itrade_trade_document_version v ON v.record_id=g.record_id AND v.revision=g.source_revision LEFT JOIN ai_agent_run ar ON ar.id=g.ai_run_id WHERE g.project_id=$1 AND g.enterprise_id=$2`,
});
const tableSets = {
  'marketing-tasks': ['ai_itrade_scoped_record', 'ai_itrade_record_assignment', 'ai_itrade_marketing_task'],
  'marketing-results': ['ai_itrade_scoped_record', 'ai_itrade_record_assignment', 'ai_itrade_marketing_task', 'ai_itrade_marketing_generation', 'ai_itrade_marketing_result_version'],
  'trade-documents': ['ai_itrade_scoped_record', 'ai_itrade_record_assignment', 'ai_itrade_trade_document'],
  'recognized-documents': ['ai_itrade_scoped_record', 'ai_itrade_record_assignment', 'ai_itrade_trade_document', 'ai_itrade_trade_document_version', 'ai_itrade_trade_recognition', 'ai_agent_run'],
  'review-reports': ['ai_itrade_scoped_record', 'ai_itrade_record_assignment', 'ai_itrade_trade_document', 'ai_itrade_trade_document_report'],
  'campaign-drafts': ['ai_itrade_scoped_record', 'ai_itrade_record_assignment', 'ai_itrade_marketing_task', 'ai_itrade_campaign', 'ai_itrade_campaign_version'],
};
function readReference(h) {
  const path = resolve(h.directory, 'B9-analysis-reference.json'), root = resolve(h.root);
  demand(path.startsWith(root + '/') && spawnSync('git', ['check-ignore', '--quiet', path], { cwd: root }).status === 0);
  for (let cursor = path; cursor !== root; cursor = dirname(cursor)) demand(!lstatSync(cursor, { throwIfNoEntry: false })?.isSymbolicLink());
  const info = lstatSync(path); demand(info.isFile() && info.size <= 1048576 && (info.mode & 0o077) === 0);
  return validateReference(JSON.parse(readFileSync(path, 'utf8')), h.owner, h.projectId);
}

export async function execute({ fixtureMutations = false, auditFault = false } = {}) {
  const checks = [], temporaryObjects = [], requests = [], sources = [];
  let h, refs, initialCounts, stage = 'helper', requestSequence = 0;
  const check = (name, pass, data = {}) => { const row = safeRow({ name, status: pass ? 'PASS' : 'FAIL', ...data }); checks.push(row); demand(pass); };
  const mark = (name, status = 'PASS', data = {}) => checks.push(safeRow({ name, status, ...data }));
  const rows = async (sql, params = []) => (await h.sql(sql, params)).rows;
  const counts = async () => (await rows(`SELECT (SELECT count(*)::int FROM ai_agent_run) AS runs,(SELECT count(*)::int FROM ai_evaluation_budget_reservation) AS reservations`))[0];
  const q = (enterpriseId, extra = {}) => '?' + new URLSearchParams({ enterpriseId, ...extra });
  const base = slot => prefix + '/trade-documents/' + slot.recordId;
  const analysis = slot => base(slot) + '/analyses/' + slot.analysisId;
  // Fixed labels and CID only; helper response objects never enter evidence.
  async function request(index, name, path, expected, options, action, slot, actions) {
    const unique = 'e' + (++requestSequence) + '_' + name;
    let result;
    try { result = index === null ? await h.anonymous(unique, path, expected, options) : await h.client(index, unique, path, expected, options); }
    catch (error) {
      const failed = h.requests.find(row => row.name === unique);
      requests.push(safeRow({ name, status: 'FAIL', ...(failed && integer(failed.status) && key(failed.correlationId)
        ? { correlationId: failed.correlationId, httpStatus: failed.status } : {}) }));
      throw error;
    }
    requests.push(safeRow({ name, status: 'PASS', correlationId: result.correlationId, httpStatus: result.response.status,
      ...(slot ? { recordId: slot.recordId, enterpriseId: slot.enterpriseId } : {}) }));
    if (action) auditRequests.push({ cid: result.correlationId, action, actions: actions ?? [action], index, slot, status: result.response.status,
      enterpriseId: slot?.enterpriseId ?? new URLSearchParams(path.split('?')[1] ?? '').get('enterpriseId'), method: options?.method ?? 'GET' });
    return result;
  }
  const auditRequests = [];
  const read = (slot, name, index = slot.member, expected = 200) => request(index, name, analysis(slot) + q(slot.enterpriseId), expected, undefined, 'trade-document.analysis-read', slot);
  async function scopeFor(index, enterpriseId) {
    const memberId = h.actor(index).id;
    const live = await rows(`SELECT e.id AS "enterpriseId",e.project_id AS "projectId",e.workspace_id AS "workspaceId",e.synthetic,e.status,
      m.id AS "membershipId",m.role_id AS "roleId",r.code,m.status AS "membershipStatus",m.disabled_at,m.removed_at,m.deleted_at,
      r.status AS "roleStatus",r.deleted_at AS "roleDeleted",u.status AS "memberStatus",u.deleted_at AS "memberDeleted",u.email_verified_at,
      w.status AS "workspaceStatus",w.deleted_at AS "workspaceDeleted",home.home_enterprise_id AS "homeEnterpriseId"
      FROM ai_itrade_enterprise e JOIN client_workspace_membership m ON m.workspace_id=e.workspace_id AND m.member_id=$2
      JOIN client_workspace_role r ON r.id=m.role_id JOIN member_user u ON u.id=m.member_id
      JOIN client_workspace w ON w.id=m.workspace_id JOIN ai_itrade_member_home home ON home.member_id=m.member_id AND home.project_id=e.project_id
      WHERE e.project_id=$1 AND e.id=$3`, [h.projectId, memberId, enterpriseId]);
    demand(live.length === 1); const s = live[0];
    demand(s.synthetic === true && [s.status, s.membershipStatus, s.roleStatus, s.memberStatus, s.workspaceStatus].every(v => v === 'active')
      && [s.disabled_at, s.removed_at, s.deleted_at, s.roleDeleted, s.memberDeleted, s.workspaceDeleted].every(v => v === null) && s.email_verified_at);
    demand(['ai-itrade-admin', 'ai-itrade-operator', 'ai-itrade-user'].includes(s.code));
    const grants = await rows(`SELECT p.code FROM client_workspace_role_permission g JOIN client_workspace_permission p ON p.id=g.permission_id WHERE g.role_id=$1 AND g.deleted_at IS NULL AND p.status='active' AND p.deleted_at IS NULL`, [s.roleId]);
    return { ...s, memberId, role: s.code.slice('ai-itrade-'.length), grants: new Set(grants.map(g => g.code)) };
  }
  async function verifyAudits() {
    for (const req of auditRequests) {
      const actual = await rows(`SELECT id,action,status,user_id,workspace_id,resource_id,method,request_summary FROM audit_log WHERE module='ai-itrade-business' AND request_summary->>'correlationId'=$1`, [req.cid]);
      demand(actual.length >= 1 && new Set(actual.map(a => a.action)).size === actual.length);
      for (const action of req.actions) demand(actual.some(a => a.action === action));
      for (const a of actual) {
        demand(req.actions.includes(a.action) && a.status === (req.status < 400 ? 'success' : 'failed') && a.method === req.method);
        demand(object(a.request_summary) && Object.keys(a.request_summary).every(field => ['correlationId', 'enterpriseId', 'projectId'].includes(field))
          && a.request_summary.correlationId === req.cid && a.request_summary.enterpriseId === req.enterpriseId);
        if (req.index === null) demand(a.user_id === null);
        else demand(a.user_id === h.actor(req.index).id || (req.status === 401 && a.user_id === null));
        if (req.slot) demand(a.request_summary.enterpriseId === req.slot.enterpriseId && a.resource_id === req.slot.recordId);
        if (req.status < 400) demand(a.request_summary.projectId === h.projectId
          && a.workspace_id === h.fixture.enterprises.find(e => e.id === req.enterpriseId)?.workspaceId);
        sources.push(safeRow({ name: 'original-audit', status: 'PASS', auditId: a.id, correlationId: req.cid }));
      }
    }
    check('request-audits', auditRequests.length > 0, { count: auditRequests.length });
  }
  try {
    const { createB9TestHttp } = await import('../../../ai-itrade/b9-test-http.mjs');
    h = await createB9TestHttp();
    stage = 'references';
    try { refs = readReference(h); } catch { mark('references', 'INCOMPLETE'); }
    if (refs) {
      mark('references'); initialCounts = await counts();
      for (let i = 0; i < 6; i++) await h.login(i);
      stage = 'analysis-core';
      let history = false, conflict = false, legacyCount = 0;
      const legacy = await rows(`SELECT p.id,p.record_id,p.format_version,p.snapshot FROM ai_itrade_trade_document_report p JOIN ai_itrade_scoped_record r ON r.id=p.record_id WHERE r.project_id=$1 AND r.synthetic=true AND p.format_version IN (1,2) ORDER BY p.id`, [h.projectId]);
      for (const slot of refs.slots) {
        stage = 'analysis-' + slot.type;
        const s = await scopeFor(slot.member, slot.enterpriseId);
        const saved = await rows(`SELECT a.id,a.source_revision,a.requester_member_id,a.idempotency_key,a.ai_run_id,a.trace_id,a.workspace_id,a.review_revision,
          r.owner_member_id,r.synthetic,r.status,r.kind,d.revision AS "currentRevision",v.draft
          FROM ai_itrade_trade_analysis a JOIN ai_itrade_scoped_record r ON r.id=a.record_id AND r.project_id=a.project_id AND r.enterprise_id=a.enterprise_id
          JOIN ai_itrade_trade_document d ON d.record_id=r.id JOIN ai_itrade_trade_document_version v ON v.record_id=r.id AND v.revision=a.source_revision
          WHERE a.id=$1 AND a.project_id=$2 AND a.enterprise_id=$3 AND a.record_id=$4`, [slot.analysisId, h.projectId, slot.enterpriseId, slot.recordId]);
        demand(saved.length === 1); const source = saved[0];
        const digest = createHash('sha256').update(JSON.stringify([h.projectId, slot.enterpriseId, s.workspaceId, slot.recordId, s.memberId, slot.idempotencyKey])).digest('hex');
        demand(source.synthetic === true && source.status === 'active' && source.kind === 'trade-document' && source.workspace_id === s.workspaceId
          && source.requester_member_id === s.memberId && source.idempotency_key === digest && source.source_revision === slot.sourceRevision
          && source.ai_run_id === slot.runId && source.trace_id === slot.traceId && source.review_revision >= slot.reviewRevision);
        demand(['workspace.context.read', 'plugin.ai-itrade.enterprise.operate', 'workspace.ai.execute', 'workspace.ai.read'].every(g => s.grants.has(g)));
        const reportBefore = await rows('SELECT snapshot,format_version FROM ai_itrade_trade_document_report WHERE id=$1 AND record_id=$2', [slot.reportId, slot.recordId]);
        demand(reportBefore.length === 1 && reportBefore[0].format_version === 3);
        const original = (await read(slot, 'detail_' + slot.type)).data; assertAnalysis(original, slot, source);
        demand(original.analysis.requestedByCurrentMember === true);
        const submitBody = { enterpriseId: slot.enterpriseId, expectedRevision: slot.sourceRevision, idempotencyKey: slot.idempotencyKey };
        const repeated = await request(slot.member, 'same_key_' + slot.type, base(slot) + '/analyses', 201, { method: 'POST', body: submitBody },
          'trade-document.analysis-request', slot, ['trade-document.analysis-request', 'trade-document.analysis-settle']);
        assertAnalysis(repeated.data, slot, source);
        demand(same(repeated.data.suggestion, original.suggestion) && same(repeated.data.review, original.review));
        const refreshed = await request(slot.member, 'refresh_' + slot.type, analysis(slot) + '/refresh', 201,
          { method: 'POST', body: { enterpriseId: slot.enterpriseId } }, 'trade-document.analysis-refresh', slot,
          ['trade-document.analysis-refresh', 'trade-document.analysis-settle']);
        assertAnalysis(refreshed.data, slot, source);
        const listed = (await request(slot.member, 'list_' + slot.type, base(slot) + '/analyses' + q(slot.enterpriseId, { page: '1', pageSize: '100' }), 200,
          undefined, 'trade-document.analysis-list', slot)).data;
        demand(listed.page === 1 && listed.pageSize === 100 && listed.total >= 1 && listed.items.some(a => a.id === slot.analysisId)
          && new Set(listed.items.map(a => a.id)).size === listed.items.length);
        if (source.currentRevision > slot.sourceRevision) history = true;
        const other = await rows('SELECT revision FROM ai_itrade_trade_document_version WHERE record_id=$1 AND revision<>$2 ORDER BY revision LIMIT 1', [slot.recordId, slot.sourceRevision]);
        if (other.length) {
          await request(slot.member, 'binding_changed_' + slot.type, base(slot) + '/analyses', 409,
            { method: 'POST', body: { ...submitBody, expectedRevision: other[0].revision } }, 'trade-document.analysis-request', slot); conflict = true;
        }
        for (const body of [{ ...submitBody, runId: slot.runId }, { ...submitBody, expectedRevision: '1' }]) {
          await request(slot.member, 'dto_' + slot.type, base(slot) + '/analyses', 400, { method: 'POST', body }, 'trade-document.analysis-request', slot);
        }
        const version = async revision => (await request(slot.member, 'version_' + slot.type, analysis(slot) + '/reviews/' + revision + q(slot.enterpriseId), 200,
          undefined, 'trade-document.analysis-review-read', slot)).data;
        const first = await version(1); assertReview(first, original.suggestion, 1);
        await request(slot.member, 'review_dto_' + slot.type, analysis(slot) + '/review', 400,
          { method: 'POST', body: { enterpriseId: slot.enterpriseId, expectedReviewRevision: source.review_revision,
            review: { summary: first.summary, items: first.items, suggestion: original.suggestion } } }, 'trade-document.analysis-review', slot);
        if (source.review_revision === 1) {
          const appended = await request(slot.member, 'review_second_' + slot.type, analysis(slot) + '/review', 201,
            { method: 'POST', body: { enterpriseId: slot.enterpriseId, expectedReviewRevision: 1, review: { summary: first.summary, items: first.items } } },
            'trade-document.analysis-review', slot);
          demand(appended.data.analysis.reviewRevision === 2);
          sources.push(safeRow({ name: 'tool-added-review', status: 'PASS', analysisId: slot.analysisId, revision: 2 }));
        }
        const second = await version(2); assertReview(second, original.suggestion, 2);
        demand(same(first, await version(1)));
        await request(slot.member, 'stale_review_' + slot.type, analysis(slot) + '/review', 409,
          { method: 'POST', body: { enterpriseId: slot.enterpriseId, expectedReviewRevision: 0, review: { summary: first.summary, items: first.items } } },
          'trade-document.analysis-review', slot);
        const reviewPage = (await request(slot.member, 'review_list_' + slot.type, analysis(slot) + '/reviews' + q(slot.enterpriseId, { page: '1', pageSize: '100' }), 200,
          undefined, 'trade-document.analysis-reviews', slot)).data;
        demand(reviewPage.total >= 2 && reviewPage.items.some(v => same(v, first)) && reviewPage.items.some(v => same(v, second)));
        const reportPath = base(slot) + '/reports/' + slot.reportId;
        const report = (await request(slot.member, 'report_read_' + slot.type, reportPath + q(slot.enterpriseId), 200, undefined, 'trade-document.report-read', slot)).data;
        demand(report.id === slot.reportId && report.formatVersion === 3 && report.snapshot.title === reportTitle
          && report.snapshot.analysis.id === slot.analysisId && report.snapshot.analysis.runId === slot.runId && report.snapshot.analysis.traceId === slot.traceId
          && report.snapshot.analysis.sourceRevision === slot.sourceRevision && report.snapshot.analysis.review.revision === slot.reviewRevision
          && same(report.snapshot.analysis.suggestion, original.suggestion) && same(report.snapshot.source.draft, source.draft)
          && same(report.snapshot, reportBefore[0].snapshot));
        const reportReview = await version(slot.reviewRevision); demand(same(report.snapshot.analysis.review, reportReview));
        const reportAgain = (await request(slot.member, 'report_repeat_' + slot.type, base(slot) + '/reports', 201,
          { method: 'POST', body: { enterpriseId: slot.enterpriseId, sourceRevision: slot.sourceRevision, analysisId: slot.analysisId, analysisRevision: slot.reviewRevision } },
          'trade-document.report-create', slot)).data;
        demand(same(reportAgain, report));
        if (!s.grants.has('plugin.ai-itrade.enterprise.export')) {
          await request(slot.member, 'report_no_export_' + slot.type, reportPath + '/export' + q(slot.enterpriseId), 403,
            { bytes: true }, 'trade-document.report-export', slot); mark('no-permission');
        }
        const exportMember = slot.exportMember ?? slot.member, exportScope = await scopeFor(exportMember, slot.enterpriseId);
        demand(exportScope.grants.has('workspace.context.read') && exportScope.grants.has('plugin.ai-itrade.enterprise.export'));
        const exported = await request(exportMember, 'report_export_' + slot.type, reportPath + '/export' + q(slot.enterpriseId), 200,
          { bytes: true }, 'trade-document.report-export', slot);
        demand(same(JSON.parse(exported.buffer.toString('utf8')), report));
        if (exportMember !== slot.member) {
          const old = (await request(exportMember, 'authorized_old_review_' + slot.type, analysis(slot) + '/reviews/1' + q(slot.enterpriseId), 200,
            undefined, 'trade-document.analysis-review-read', slot)).data; demand(same(old, first));
        }
        const bound = await rows(`SELECT ar.id,ar.status,ar.job_id,ar.input,ar.snapshot,t.prompt_tokens,t.completion_tokens,t.id AS "traceId",t.status AS "traceStatus",t.correlation_id AS "correlationId"
          FROM ai_agent_run ar JOIN ai_execution_trace t ON t.id=$2 AND t.job_id=ar.job_id AND t.project_id=ar.project_id
          WHERE ar.id=$1 AND ar.project_id=$3 AND ar.workspace_id=$4 AND ar.member_id=$5 AND ar.agent_code='itrade-trade-analysis-v1'
            AND t.capability_code='text.generate'`, [slot.runId, slot.traceId, h.projectId, s.workspaceId, s.memberId]);
        demand(bound.length === 1 && bound[0].status === 'succeeded' && bound[0].traceStatus === 'succeeded' && key(bound[0].correlationId)
          && bound[0].prompt_tokens > 0 && bound[0].completion_tokens > 0 && bound[0].input?.documentType === slot.type
          && bound[0].input?.text === source.draft.text && same(JSON.parse(bound[0].input.fieldsJson), source.draft.fields)
          && bound[0].snapshot?.agent?.code === 'itrade-trade-analysis-v1' && bound[0].snapshot?.agent?.instructions?.includes(analysisPrompt));
        const audits = await rows(`SELECT id FROM audit_log WHERE module='ai-itrade-business' AND status='success' AND action IN ('trade-document.analysis-request','trade-document.analysis-settle')
          AND resource_id=$1 AND request_summary->>'projectId'=$2 AND request_summary->>'correlationId'=$3 AND user_id=$4`,
        [slot.recordId, h.projectId, bound[0].correlationId, s.memberId]);
        demand(audits.length > 0); sources.push(safeRow({ name: 'original-run-trace', status: 'PASS', runId: slot.runId, traceId: slot.traceId, correlationId: bound[0].correlationId }));
      }
      for (const before of legacy) {
        const after = await rows('SELECT snapshot,format_version FROM ai_itrade_trade_document_report WHERE id=$1 AND record_id=$2', [before.id, before.record_id]);
        demand(after.length === 1 && same(after[0].snapshot, before.snapshot) && after[0].format_version === before.format_version); legacyCount++;
      }
      for (const name of ['analysis-contract', 'analysis-idempotence', 'review-versions-cas', 'report-v3-idempotence', 'report-authorized-export', 'run-trace-original-audit']) mark(name);
      mark('binding-conflict', conflict ? 'PASS' : 'INCOMPLETE'); mark('historical-source', history ? 'PASS' : 'INCOMPLETE');
      mark('report-legacy-immutable', legacyCount > 0 ? 'PASS' : 'INCOMPLETE', { count: legacyCount });

      stage = 'overview';
      const asOf = new Date().toISOString(); let paginationCount = 0, unavailable = false, ownCount = 0;
      const installed = new Set((await rows(`SELECT name FROM unnest($1::text[]) t(name) WHERE to_regclass('public.'||name) IS NOT NULL`,
        [[...new Set(Object.values(tableSets).flat())]])).map(r => r.name));
      for (let index = 0; index < 6; index++) {
        const enterprise = h.fixture.enterprises[index < 3 ? 0 : 1];
        const s = await scopeFor(index, enterprise.id);
        demand(s.homeEnterpriseId === enterprise.id); // No role/header shortcut establishes this fact.
        if (!s.grants.has('workspace.context.read')) {
          await request(index, 'no_view_overview', prefix + '/business-overview' + q(enterprise.id), 403, undefined, 'trade-document.overview-read');
          await request(index, 'no_view_details', prefix + '/business-overview/trade-documents' + q(enterprise.id), 403, undefined, 'trade-document.overview-details');
          mark('no-permission'); continue;
        }
        const source = {};
        for (const [name, statement] of Object.entries(sourceSql)) {
          const needed = { records: ['ai_itrade_scoped_record'], assignments: ['ai_itrade_record_assignment'], marketingIds: tableSets['marketing-tasks'],
            tradeIds: tableSets['trade-documents'], results: tableSets['marketing-results'], reports: tableSets['review-reports'],
            campaigns: tableSets['campaign-drafts'], recognitions: tableSets['recognized-documents'] }[name];
          source[name] = needed.every(table => installed.has(table)) ? await rows(statement, [h.projectId, enterprise.id]) : [];
        }
        source.marketingIds = source.marketingIds.map(r => r.id); source.tradeIds = source.tradeIds.map(r => r.id);
        for (const days of [7, 30, 90]) {
          stage = 'overview-' + index + '-' + days;
          const window = windowFor(days, asOf), query = q(enterprise.id, { days: String(days), asOf });
          const overview = (await request(index, 'overview_' + index + '_' + days, prefix + '/business-overview' + query, 200, undefined, 'trade-document.overview-read')).data;
          assertMetadata(overview, s, window);
          demand(exact(overview, ['enterpriseId', 'asOf', 'from', 'to', 'timeZone', 'days', 'recordVisibility', 'synthetic', 'metrics'])
            && Array.isArray(overview.metrics) && same(overview.metrics.map(m => m.id), metricIds));
          for (const metric of overview.metrics) {
            const available = tableSets[metric.id].every(table => installed.has(table));
            assertMetric(metric, available);
            if (!available) { demand(metric.status === 'unavailable' && metric.value === null && metric.reason === 'DATA_SOURCE_NOT_INSTALLED'); unavailable = true; continue; }
            demand(metric.status === 'ready' && integer(metric.value));
            const expected = recomputeMetric(metric.id, source, s, window); demand(metric.value === expected.length);
            const size = 2, pages = Math.max(1, Math.ceil(expected.length / size));
            demand(pages <= 500); // Fail closed if the root fixture is unexpectedly large.
            const all = [];
            for (let page = 1; page <= pages + 1; page++) {
              const detail = (await request(index, 'details_' + index + '_' + days + '_' + metric.id + '_' + page,
                prefix + '/business-overview/' + metric.id + q(enterprise.id, { days: String(days), asOf, page: String(page), pageSize: String(size) }),
                200, undefined, 'trade-document.overview-details')).data;
              assertMetadata(detail, s, window); demand(detail.metricId === metric.id); assertPage(detail, expected, page, size);
              all.push(...detail.items.map(item => item.id)); paginationCount++;
            }
            demand(new Set(all).size === all.length && same(all, expected.map(row => row.id)));
            if (s.role === 'user') ownCount++;
          }
        }
      }
      mark('overview-recalculation', unavailable ? 'INCOMPLETE' : 'PASS'); mark('overview-pagination', paginationCount ? 'PASS' : 'INCOMPLETE', { count: paginationCount });
      mark('overview-own-assigned', ownCount ? 'PASS' : 'INCOMPLETE', { count: ownCount });

      stage = 'denials'; const primary = refs.slots[0];
      await read(primary, 'anonymous_analysis', null, 401);
      await request(null, 'anonymous_overview', prefix + '/business-overview' + q(primary.enterpriseId), 401, undefined, 'trade-document.overview-read'); mark('anonymous');
      await read(primary, 'foreign_user_analysis', 5, 403);
      await request(5, 'foreign_user_overview', prefix + '/business-overview' + q(primary.enterpriseId), 403, undefined, 'trade-document.overview-read'); mark('cross-enterprise');
      const assignment = await rows('SELECT 1 FROM ai_itrade_record_assignment WHERE record_id=$1 AND project_id=$2 AND enterprise_id=$3 AND member_id=$4',
        [primary.recordId, h.projectId, primary.enterpriseId, h.actor(2).id]);
      const parent = (await rows('SELECT owner_member_id FROM ai_itrade_scoped_record WHERE id=$1', [primary.recordId]))[0];
      if (assignment.length === 0 && parent.owner_member_id !== h.actor(2).id) { await read(primary, 'unassigned_user', 2, 403); mark('cross-user'); }
      else mark('cross-user', 'INCOMPLETE');
      await request(1, 'forged_analysis', analysis(primary) + q('forged-b9-enterprise'), 403, undefined, 'trade-document.analysis-read', { ...primary, enterpriseId: 'forged-b9-enterprise' });
      await request(1, 'forged_overview', prefix + '/business-overview' + q('forged-b9-enterprise'), 403, undefined, 'trade-document.overview-read'); mark('forged-enterprise');
      for (const extra of [{ days: '8' }, { days: '30', role: 'admin' }, { days: '30', workspaceId: 'forged' }, { days: '30', asOf: '2026-02-30T00:00:00.000Z' }]) {
        await request(1, 'overview_dto', prefix + '/business-overview' + q(primary.enterpriseId, extra), 400, undefined, 'trade-document.overview-read');
      }
      await request(1, 'details_dto', prefix + '/business-overview/trade-documents' + q(primary.enterpriseId, { page: '0' }), 400, undefined, 'trade-document.overview-details'); mark('strict-dto');
      if (fixtureMutations) { stage = 'fixture-mutations'; await fixtureChecks({ h, refs, rows, read, request, q, analysis, scopeFor, mark, temporaryObjects }); }
      if (auditFault) { stage = 'audit-fault'; await auditFaultCheck({ h, slot: primary, rows, request, q, analysis, mark, temporaryObjects,
        nextCorrelation: name => h.invocation + '_e' + (requestSequence + 1) + '_' + name }); }
      stage = 'audits'; await verifyAudits();
    }
  } catch (error) {
    // Never print caught provider/HTTP/SQL/config exceptions, including assertion diffs.
    if (typeof error?.message === 'string' && error.message.startsWith('ORIGINAL_RATE_LIMIT_')) mark('original-rate-limit', 'FAIL', { httpStatus: 429 });
    else mark(stage, h && stage !== 'references' ? 'FAIL' : 'INCOMPLETE');
  } finally {
    if (h && initialCounts) {
      try { const final = await counts(); mark('no-new-model-requests', final.runs === initialCounts.runs && final.reservations === initialCounts.reservations ? 'PASS' : 'FAIL',
        { runsBefore: initialCounts.runs, runsAfter: final.runs, reservationsBefore: initialCounts.reservations, reservationsAfter: final.reservations }); }
      catch { mark('no-new-model-requests', 'FAIL'); }
    }
  }
  for (const name of required) if (!checks.some(row => row.name === name)) mark(name, 'NOT_RUN');
  const evidence = { status: resultStatus(checks, temporaryObjects), baseline, overviewSource, newModelRequests: 0,
    checks: checks.map(safeRow), requests: requests.map(safeRow), sources: sources.map(safeRow), temporaryObjects: temporaryObjects.map(safeRow) };
  if (h) try { h.persist('B9-modules-http.json', evidence); } catch { evidence.status = 'FAIL'; }
  console.log(JSON.stringify({ status: evidence.status, newModelRequests: 0, checks: checks.length, requests: requests.length,
    temporaryObjects: temporaryObjects.length }));
  if (evidence.status !== 'PASS') process.exitCode = 1;
  return evidence;
}

// These opt-ins run ONLY on root's already verified synthetic fixtures, through h.sql's target guard.
async function fixtureChecks({ h, refs, rows, read, request, q, analysis, scopeFor, mark, temporaryObjects }) {
  const slot = refs.slots[0], s = await scopeFor(1, slot.enterpriseId), userId = h.actor(2).id;
  // Original memberships may predate the idempotent enterprise fixture and retain
  // their original generated IDs. The authoritative row was already read above.
  demand(key(s.membershipId) && h.fixture.memberships.some(m => m.memberId === s.memberId && m.roleId === s.roleId && m.workspaceId === s.workspaceId));
  const overview = (index, name, expected) => request(index, name, prefix + '/business-overview' + q(slot.enterpriseId), expected,
    undefined, 'trade-document.overview-read');
  const fixedWindow = windowFor(90, new Date().toISOString());
  async function checkAssignedOverview(name) {
    const userScope = await scopeFor(2, slot.enterpriseId), params = [h.projectId, slot.enterpriseId];
    const data = { records: await rows(sourceSql.records, params), assignments: await rows(sourceSql.assignments, params),
      tradeIds: (await rows(sourceSql.tradeIds, params)).map(r => r.id) };
    const expected = recomputeMetric('trade-documents', data, userScope, fixedWindow), size = 100;
    demand(expected.length <= 10000);
    for (let page = 1; page <= Math.max(1, Math.ceil(expected.length / size)) + 1; page++) {
      const result = (await request(2, name, prefix + '/business-overview/trade-documents'
        + q(slot.enterpriseId, { days: '90', asOf: fixedWindow.asOf, page: String(page), pageSize: String(size) }), 200,
      undefined, 'trade-document.overview-details')).data;
      assertMetadata(result, userScope, fixedWindow); assertPage(result, expected, page, size);
    }
  }
  const state = name => { const item = { name, status: 'CLEANUP_REQUIRED' }; temporaryObjects.push(item); return item; };
  const assignmentParams = [h.projectId, slot.enterpriseId, slot.recordId, userId];
  const assignmentSql = 'SELECT created_at FROM ai_itrade_record_assignment WHERE project_id=$1 AND enterprise_id=$2 AND record_id=$3 AND member_id=$4';
  const absent = await rows(assignmentSql, assignmentParams);
  const parent = await rows('SELECT owner_member_id,synthetic FROM ai_itrade_scoped_record WHERE id=$1 AND project_id=$2 AND enterprise_id=$3', [slot.recordId, h.projectId, slot.enterpriseId]);
  if (absent.length === 0 && parent.length === 1 && parent[0].synthetic && parent[0].owner_member_id !== userId) {
    await checkAssignedOverview('before_assignment_overview');
    const marker = new Date(), cleanup = state('temporary-assignment');
    try {
      demand((await h.sql(`INSERT INTO ai_itrade_record_assignment(project_id,enterprise_id,record_id,member_id,created_at)
        SELECT $1,$2,$3,$4,$5 WHERE EXISTS(SELECT 1 FROM ai_itrade_scoped_record r WHERE r.id=$3 AND r.project_id=$1 AND r.enterprise_id=$2 AND r.synthetic=true AND r.status='active')`, [...assignmentParams, marker])).rowCount === 1);
      const allowed = (await read(slot, 'assigned_analysis', 2)).data; demand(allowed.analysis.id === slot.analysisId && allowed.analysis.requestedByCurrentMember === false);
      await checkAssignedOverview('assigned_overview');
    } finally {
      const current = await rows(assignmentSql, assignmentParams);
      if (current.length) {
        demand(current.length === 1 && iso(current[0].created_at) === iso(marker));
        demand((await h.sql('DELETE FROM ai_itrade_record_assignment WHERE project_id=$1 AND enterprise_id=$2 AND record_id=$3 AND member_id=$4 AND created_at=$5', [...assignmentParams, marker])).rowCount === 1);
      }
      demand((await rows(assignmentSql, assignmentParams)).length === 0); cleanup.status = 'REMOVED';
    }
    await read(slot, 'withdrawn_assignment', 2, 403); await checkAssignedOverview('withdrawn_overview'); mark('assignment-revocation');
  } else mark('assignment-revocation', 'INCOMPLETE');

  const membershipParams = [s.membershipId, s.memberId, s.workspaceId, s.roleId];
  const membershipSql = `SELECT status,disabled_at,removed_at,deleted_at,session_version FROM client_workspace_membership WHERE id=$1 AND member_id=$2 AND workspace_id=$3 AND role_id=$4`;
  const before = await rows(membershipSql, membershipParams);
  demand(before.length === 1 && before[0].status === 'active' && [before[0].disabled_at, before[0].removed_at, before[0].deleted_at].every(v => v === null));
  const memberMarker = new Date(), membershipCleanup = state('temporary-membership');
  try {
    demand((await h.sql(`UPDATE client_workspace_membership SET status='disabled',disabled_at=$5 WHERE id=$1 AND member_id=$2 AND workspace_id=$3 AND role_id=$4
      AND status='active' AND disabled_at IS NULL AND removed_at IS NULL AND deleted_at IS NULL AND session_version=$6`, [...membershipParams, memberMarker, before[0].session_version])).rowCount === 1);
    await read(slot, 'inactive_membership_analysis', 1, 403); await overview(1, 'inactive_membership_overview', 403);
  } finally {
    const current = await rows(membershipSql, membershipParams); demand(current.length === 1);
    if (!same(current, before)) {
      demand(current[0].status === 'disabled' && iso(current[0].disabled_at) === iso(memberMarker)
        && current[0].removed_at === null && current[0].deleted_at === null && current[0].session_version === before[0].session_version);
      demand((await h.sql(`UPDATE client_workspace_membership SET status='active',disabled_at=NULL WHERE id=$1 AND member_id=$2 AND workspace_id=$3 AND role_id=$4
        AND status='disabled' AND disabled_at=$5 AND removed_at IS NULL AND deleted_at IS NULL AND session_version=$6`, [...membershipParams, memberMarker, before[0].session_version])).rowCount === 1);
    }
    demand(same(await rows(membershipSql, membershipParams), before)); membershipCleanup.status = 'REMOVED';
  }
  await read(slot, 'restored_membership_analysis'); await overview(1, 'restored_membership_overview', 200); mark('inactive-membership');

  // Withdraw original active grants temporarily; never create grants or restore a previously revoked row.
  for (const permission of ['workspace.context.read', 'workspace.ai.execute']) {
    const grant = await rows(`SELECT g.id,g.deleted_at FROM client_workspace_role_permission g JOIN client_workspace_permission p ON p.id=g.permission_id
      JOIN client_workspace_role r ON r.id=g.role_id WHERE g.role_id=$1 AND r.workspace_id=$2 AND r.status='active' AND r.deleted_at IS NULL
        AND p.code=$3 AND p.status='active' AND p.deleted_at IS NULL`, [s.roleId, s.workspaceId, permission]);
    demand(grant.length === 1 && grant[0].deleted_at === null);
    const marker = new Date(), cleanup = state('temporary-grant-' + (permission === 'workspace.context.read' ? 'view' : 'execute'));
    try {
      demand((await h.sql('UPDATE client_workspace_role_permission SET deleted_at=$1 WHERE id=$2 AND role_id=$3 AND deleted_at IS NULL', [marker, grant[0].id, s.roleId])).rowCount === 1);
      if (permission === 'workspace.context.read') { await read(slot, 'revoked_view_analysis', 1, 403); await overview(1, 'revoked_view_overview', 403); }
      else await request(1, 'revoked_execute', analysis(slot) + '/refresh', 403, { method: 'POST', body: { enterpriseId: slot.enterpriseId } }, 'trade-document.analysis-refresh', slot);
    } finally {
      const current = await rows('SELECT deleted_at FROM client_workspace_role_permission WHERE id=$1 AND role_id=$2', [grant[0].id, s.roleId]); demand(current.length === 1);
      if (current[0].deleted_at !== null) {
        demand(iso(current[0].deleted_at) === iso(marker));
        demand((await h.sql(`UPDATE client_workspace_role_permission g SET deleted_at=NULL FROM client_workspace_role r
          WHERE g.id=$1 AND g.role_id=$2 AND g.deleted_at=$3 AND r.id=g.role_id AND r.workspace_id=$4 AND r.status='active' AND r.deleted_at IS NULL`,
        [grant[0].id, s.roleId, marker, s.workspaceId])).rowCount === 1);
      }
      demand((await rows('SELECT deleted_at FROM client_workspace_role_permission WHERE id=$1 AND role_id=$2', [grant[0].id, s.roleId]))[0]?.deleted_at === null);
      cleanup.status = 'REMOVED';
    }
  }
  await read(slot, 'restored_grants_analysis'); mark('revoked-grant');
  if (typeof h.setActorStatus !== 'function') { mark('disabled-old-session', 'NOT_RUN'); return; }
  // Account 4's original active status is read and restored only via the existing Admin API.
  const account = h.actor(4), old = await rows('SELECT id,status,deleted_at FROM member_user WHERE id=$1', [account.id]);
  demand(old.length === 1 && old[0].status === 'active' && old[0].deleted_at === null);
  const cleanup = state('temporary-account-status'); let disabledByThisRun;
  const e = h.fixture.enterprises[1];
  try {
    await h.setActorStatus(4, 'disabled', 'e_disable_actor');
    disabledByThisRun = await rows('SELECT status,deleted_at,updated_at,token_version FROM member_user WHERE id=$1', [account.id]);
    demand(disabledByThisRun.length === 1 && disabledByThisRun[0].status === 'disabled' && disabledByThisRun[0].deleted_at === null);
    await request(4, 'disabled_old_session', prefix + '/business-overview' + q(e.id), 401, undefined, 'trade-document.overview-read');
  } finally {
    const current = await rows('SELECT status,deleted_at,updated_at,token_version FROM member_user WHERE id=$1', [account.id]);
    demand(current.length === 1 && current[0].deleted_at === null);
    if (current[0].status === 'disabled') {
      // An ambiguous admin response is not proof that we own this disabled state; leave explicit cleanup failure.
      demand(disabledByThisRun && same(current, disabledByThisRun)); await h.setActorStatus(4, 'active', 'e_restore_actor');
    } else demand(current[0].status === 'active');
    demand((await rows('SELECT status FROM member_user WHERE id=$1', [account.id]))[0]?.status === 'active'); cleanup.status = 'REMOVED';
  }
  // Restoration must not resurrect the revoked cookie. No session rows/tokenVersion are ever restored.
  await request(4, 'restored_account_old_session', prefix + '/business-overview' + q(e.id), 401, undefined, 'trade-document.overview-read'); mark('disabled-old-session');
}

export function auditFaultPlan({ name, projectId, enterpriseId, memberId, recordId, correlationId }) {
  demand(/^b9_fault_[a-f0-9]{32}$/.test(name) && [projectId, enterpriseId, memberId, recordId, correlationId].every(key));
  // DDL cannot parameterize an identifier/function body. Every interpolation is a validated identifier, never arbitrary text.
  const literal = value => "'" + value + "'";
  return {
    createFunction: 'CREATE FUNCTION public.' + name + '() RETURNS trigger LANGUAGE plpgsql AS $b9$ BEGIN IF '
      + "NEW.module='ai-itrade-business' AND NEW.action='trade-document.analysis-review' AND NEW.status='success' AND NEW.user_id=" + literal(memberId)
      + ' AND NEW.resource_id=' + literal(recordId) + " AND NEW.request_summary->>'projectId'=" + literal(projectId)
      + " AND NEW.request_summary->>'enterpriseId'=" + literal(enterpriseId) + " AND NEW.request_summary->>'correlationId'=" + literal(correlationId)
      + ' AND EXISTS(SELECT 1 FROM ai_itrade_scoped_record r WHERE r.id=' + literal(recordId) + ' AND r.project_id=' + literal(projectId)
      + ' AND r.enterprise_id=' + literal(enterpriseId) + " AND r.synthetic=true) THEN RAISE EXCEPTION 'synthetic B9 audit outage'; END IF; RETURN NEW; END; $b9$",
    createTrigger: 'CREATE TRIGGER ' + name + ' BEFORE INSERT ON public.audit_log FOR EACH ROW EXECUTE FUNCTION public.' + name + '()',
    dropTrigger: 'DROP TRIGGER ' + name + ' ON public.audit_log', dropFunction: 'DROP FUNCTION public.' + name + '()',
  };
}
async function auditFaultCheck({ h, slot, rows, request, q, analysis, mark, temporaryObjects, nextCorrelation }) {
  const name = 'b9_fault_' + randomUUID().replaceAll('-', ''), correlationId = nextCorrelation('audit_fault');
  const plan = auditFaultPlan({ name, projectId: h.projectId, enterpriseId: slot.enterpriseId, memberId: h.actor(slot.member).id, recordId: slot.recordId, correlationId });
  const objectsSql = `SELECT EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname=$1) AS fn,
    EXISTS(SELECT 1 FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relname='audit_log' AND t.tgname=$1) AS trigger`;
  const objects = async () => (await rows(objectsSql, [name]))[0];
  const before = await rows('SELECT review_revision,updated_at FROM ai_itrade_trade_analysis WHERE id=$1 AND record_id=$2 AND project_id=$3', [slot.analysisId, slot.recordId, h.projectId]);
  demand(before.length === 1);
  const savedSql = 'SELECT revision,content,confirmed_by,confirmed_at FROM ai_itrade_trade_analysis_review WHERE analysis_id=$1 ORDER BY revision';
  const saved = await rows(savedSql, [slot.analysisId]), latest = saved.at(-1);
  demand(latest && latest.revision === before[0].review_revision);
  const absent = await objects(); demand(!absent.fn && !absent.trigger);
  const cleanup = { name, status: 'CLEANUP_REQUIRED' }; temporaryObjects.push(cleanup);
  try {
    await h.sql(plan.createFunction); await h.sql(plan.createTrigger);
    const failed = await request(slot.member, 'audit_fault', analysis(slot) + '/review', 503,
      { method: 'POST', body: { enterpriseId: slot.enterpriseId, expectedReviewRevision: latest.revision, review: latest.content } }, 'trade-document.analysis-review', slot);
    demand(failed.correlationId === correlationId);
    demand(same(await rows('SELECT review_revision,updated_at FROM ai_itrade_trade_analysis WHERE id=$1 AND record_id=$2 AND project_id=$3', [slot.analysisId, slot.recordId, h.projectId]), before)
      && same(await rows(savedSql, [slot.analysisId]), saved));
    const report = await request(slot.member, 'audit_fault_old_review', analysis(slot) + '/reviews/1' + q(slot.enterpriseId), 200,
      undefined, 'trade-document.analysis-review-read', slot); demand(report.data.revision === 1);
  } finally {
    const current = await objects(); if (current.trigger) await h.sql(plan.dropTrigger); if (current.fn) await h.sql(plan.dropFunction);
    const remaining = await objects(); demand(!remaining.fn && !remaining.trigger); cleanup.status = 'REMOVED';
  }
  mark('audit-rollback');
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  let options;
  try { options = parseArguments(process.argv.slice(2)); }
  catch { console.error(JSON.stringify({ status: 'REJECTED', check: 'explicit-execute-required', newModelRequests: 0 })); process.exitCode = 2; }
  if (options) await execute(options);
}
