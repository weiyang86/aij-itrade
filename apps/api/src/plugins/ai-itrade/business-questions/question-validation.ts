import { ServiceUnavailableException } from "@nestjs/common";
import { QUESTIONS, type QuestionAnswer, type QuestionId, type QuestionSnapshot } from "./types";
import { DEFINITIONS_V2 } from "../business-overview-extension/metrics";
import type { MetricIdV2, OverviewMetricV2 } from "../business-overview-extension/types";
import { LEAD_STATUSES } from "../leads/leads.dto";
import type { ExtensionItem } from "../business-overview-extension/types";
import { DECISIONS, type DecisionId, type DecisionAnswer, type DecisionSnapshot, type SavedSnapshot, type SavedAnswer, type SavedQuestionId } from "./decision-types";

const invalid = () => new ServiceUnavailableException({ code: "QUESTION_SNAPSHOT_INVALID" });
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const exact = (v: unknown, keys: string[]): v is Record<string, unknown> => object(v)
  && Object.keys(v).length === keys.length && keys.every(k => Object.hasOwn(v, k));
const text = (v: unknown, max: number): v is string => typeof v === "string" && !!v.trim() && v.length <= max;
const id = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_-]{1,128}$(?![\s\S])/.test(v);
const time = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(v)
  && Number.isFinite(Date.parse(v)) && new Date(v).toISOString() === v;
const claims = /[\p{Nd}]|收入|营收|利润|增长|增幅|效率|法律|合法|违法|合规结论|revenue|profit|growth|efficien|legal|lawful/iu;
const decisionClaims = /[\p{Nd}]|收入|营收|利润|增长|增幅|效率|法律|合法|违法|合规结论|成交|转化率|风险|安全无虞|因果|导致|因此|因而|revenue|profit|growth|efficien|legal|lawful|conversion|caus|risk.score/iu;
const chineseDigits: Readonly<Record<string, number>> = { 零: 0, 〇: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
function decisionNarrative(v: unknown, max: number, snapshot: SavedSnapshot): v is string {
  if (!text(v, max) || /[\p{Nd}]|百分之/u.test(v)
    || /\bfrom\b|\bto\b|起止.{0,12}相同|时间窗.{0,12}相同/iu.test(v)) return false;
  // This number describes the saved metric schema, never a business record value.
  // Check the original text in place; the returned model content is never stripped or rewritten.
  for (const match of v.matchAll(/([零〇一二两三四五六七八九十百千万亿]+)(条|个|份|项|类|次|元|位|家|笔|单|成)/gu)) {
    if (!["项", "类", "个"].includes(match[2]) || chineseDigits[match[1]] !== snapshot.metrics.length
      || !/^(?:计数记录|统计指标|指标)/u.test(v.slice(match.index + match[0].length))) return false;
  }
  return v.split(/[。！？；，,;!?]/u).every(clause => {
    if (!decisionClaims.test(clause)) return true;
    const negative = /不代表|不等于|不构成|不表示|不表明|避免(?:误读|误解|误判)为|(?:不能|无法|不得|不可|不应)(?:据此)?(?:判断|推断|推算|推导|解读为|误读为|误解为|证明|得出|当作|视为|说明|用于跨期)/u.exec(clause);
    return !!negative && !/但|然而|反而|实际|仍然|不过|却/u.test(clause)
      && !/并|且|也|同时|以及|仍/u.test(clause.slice(negative.index + negative[0].length))
      && !/不是|并非|不必|无需|无须|不要|没有必要/u.test(clause.slice(0, negative.index))
      && !decisionClaims.test(clause.slice(0, negative.index));
  });
}
function narrative(v: unknown, max: number, decision: boolean, snapshot: SavedSnapshot): v is string {
  if (decision) return decisionNarrative(v, max, snapshot);
  const forbidden = claims;
  if (!text(v, max)) return false;
  if (/[\p{Nd}]/u.test(v)) return false;
  if (/\bfrom\b|\bto\b|起止.{0,12}相同|时间窗.{0,12}相同/iu.test(v)) return false;
  // A forbidden inference may be named only in an explicit disclaimer in the
  // same clause. Commas and contrast words cannot carry that negation forward.
  return v.split(/[。！？；，,;!?]/u).every(clause => {
    if (!forbidden.test(clause)) return true;
    const negative = /不代表|不等于|不构成|(?:不能|无法|不得|不可|不应)(?:据此)?(?:判断|推断|推算|推导|解读为|证明|得出|当作|视为|说明|用于跨期)/u.exec(clause);
    return !!negative && !/但是|然而|反而|实际|仍然|不过|却/u.test(clause)
      && !forbidden.test(clause.slice(0, negative.index));
  });
}

// Minimal adaptation of B9 analysis-output.ts at 411580a: reject duplicate JSON keys before normalization.
function rejectDuplicateKeys(raw: string) {
  const stack: { object: boolean; key: boolean; keys: Set<string> }[] = [];
  for (const match of raw.matchAll(/"(?:\\[\s\S]|[^"\\])*"|[{}[\],:]/g)) {
    const token = match[0], frame = stack.at(-1);
    if (token === "{" || token === "[") stack.push({ object: token === "{", key: true, keys: new Set() });
    else if (token === "}" || token === "]") stack.pop();
    else if (token === "," && frame?.object) frame.key = true;
    else if (token.startsWith('"') && frame?.object && frame.key) {
      const key = JSON.parse(token) as string;
      if (frame.keys.has(key)) throw new Error("QUESTION_OUTPUT_INVALID");
      frame.keys.add(key); frame.key = false;
    }
  }
}

/** Validate and copy trusted adapter/stored JSON; HTTP callers can never supply a snapshot. */
export function questionSnapshot(value: unknown, questionId: QuestionId, enterpriseId: string): QuestionSnapshot {
  return savedSnapshot(value, questionId, enterpriseId, false) as QuestionSnapshot;
}
export function decisionSnapshot(value: unknown, questionId: DecisionId, enterpriseId: string): DecisionSnapshot {
  return savedSnapshot(value, questionId, enterpriseId, true) as DecisionSnapshot;
}
function savedSnapshot(value: unknown, questionId: SavedQuestionId, enterpriseId: string, decision: boolean): SavedSnapshot {
  const definition: { days: 7 | 30 | 90; metricIds: readonly MetricIdV2[] } = decision ? DECISIONS[questionId as DecisionId] : QUESTIONS[questionId as QuestionId];
  if (!definition || !exact(value, ["enterpriseId", "asOf", "from", "to", "timeZone", "days", "recordVisibility", "synthetic", "metrics", "sources", "sourceRecordIds"])
    || value.enterpriseId !== enterpriseId || value.days !== definition.days || value.timeZone !== "Asia/Shanghai"
    || !time(value.asOf) || !time(value.from) || !time(value.to) || value.asOf !== value.to
    || Date.parse(value.to) - Date.parse(value.from) !== definition.days * 86400000
    || !["enterprise", "own-or-assigned"].includes(String(value.recordVisibility)) || typeof value.synthetic !== "boolean"
    || !Array.isArray(value.metrics) || value.metrics.length !== definition.metricIds.length
    || !Array.isArray(value.sources) || value.sources.length > 10
    || !Array.isArray(value.sourceRecordIds) || value.sourceRecordIds.length > 500
    || !value.sourceRecordIds.every(id) || new Set(value.sourceRecordIds).size !== value.sourceRecordIds.length) throw invalid();
  const metrics: OverviewMetricV2[] = value.metrics.map((metric: unknown) => {
    if (!object(metric) || Object.keys(metric).some(k => !["id", "label", "value", "status", "reason", "definition", "timeField", "dedupKey"].includes(k))
      || !definition.metricIds.includes(metric.id as MetricIdV2) || metric.status !== "ready"
      || !Number.isSafeInteger(metric.value) || (metric.value as number) < 0
      || !text(metric.label, 100) || !text(metric.definition, 800) || !text(metric.timeField, 160) || !text(metric.dedupKey, 160)
      || (metric.reason !== undefined && !text(metric.reason, 300))) throw invalid();
    return { id: metric.id as MetricIdV2, label: metric.label, value: metric.value as number, status: "ready",
      definition: metric.definition, timeField: metric.timeField, dedupKey: metric.dedupKey,
      ...(metric.reason === undefined ? {} : { reason: metric.reason as string }) };
  });
  if (new Set(metrics.map(m => m.id)).size !== definition.metricIds.length) throw invalid();
  if (decision && metrics.some((m, i) => {
    const d = DEFINITIONS_V2[m.id];
    return m.id !== definition.metricIds[i] || m.label !== d.label || m.definition !== d.definition || m.timeField !== d.timeField || m.dedupKey !== d.dedupKey;
  })) throw invalid();
  const sourceRecordIds = value.sourceRecordIds as string[];
  const sources = value.sources.map((source: unknown) => {
    const extension = decision && object(source) && ["publication-records", "lead-records"].includes(String(source.metricId));
    if (!exact(source, ["id", "recordId", "kind", "title", "createdAt", "href", "metricId", ...(extension ? ["campaignId", "publicationId", "status"] : [])])
      || typeof source.id !== "string" || !/^[A-Za-z0-9_:-]{1,256}$(?![\s\S])/.test(source.id) || !id(source.recordId) || !sourceRecordIds.includes(source.recordId)
      || !definition.metricIds.includes(source.metricId as MetricIdV2) || !(extension ? ["publication", "lead"] : ["marketing", "trade", "campaign"]).includes(String(source.kind))
      || !text(source.title, 160) || !text(source.href, 1000) || !time(source.createdAt)
      || Date.parse(source.createdAt) < Date.parse(value.from as string) || Date.parse(source.createdAt) >= Date.parse(value.to as string)) throw invalid();
    if (extension) {
      const publication = source.metricId === "publication-records";
      if (!id(source.campaignId) || !(id(source.publicationId) || (!publication && source.publicationId === null)) || source.kind !== (publication ? "publication" : "lead")
        || !(publication ? ["published", "withdrawn"] : [...LEAD_STATUSES]).includes(String(source.status))
        || (publication && source.id !== source.publicationId)) throw invalid();
      return { id: source.id, recordId: source.recordId, kind: source.kind as "publication" | "lead", title: source.title, createdAt: source.createdAt, href: source.href,
        metricId: source.metricId as MetricIdV2, campaignId: source.campaignId, publicationId: source.publicationId, status: source.status as ExtensionItem["status"] } as ExtensionItem & { metricId: MetricIdV2 };
    }
    if (decision) {
      const kinds = { "marketing-tasks": "marketing", "marketing-results": "marketing", "trade-documents": "trade",
        "recognized-documents": "trade", "review-reports": "trade", "campaign-drafts": "campaign" } as const;
      if (source.kind !== kinds[source.metricId as keyof typeof kinds]) throw invalid();
    }
    return { id: source.id, recordId: source.recordId, kind: source.kind as "marketing" | "trade" | "campaign",
      title: source.title, createdAt: source.createdAt, href: source.href, metricId: source.metricId as MetricIdV2 };
  });
  const hasData = metrics.some(m => m.value! > 0);
  if (hasData !== (sourceRecordIds.length > 0) || (!hasData && sources.length > 0)) throw invalid();
  return { enterpriseId, asOf: value.asOf, from: value.from, to: value.to, timeZone: "Asia/Shanghai", days: definition.days,
    recordVisibility: value.recordVisibility as QuestionSnapshot["recordVisibility"], synthetic: value.synthetic,
    metrics, sources, sourceRecordIds: [...sourceRecordIds] };
}

/** No markdown extraction, coercion, extra keys or prose facts; numeric truth comes only from the snapshot. */
export function questionAnswer(value: unknown, snapshot: QuestionSnapshot): QuestionAnswer {
  return savedAnswer(value, snapshot, false) as QuestionAnswer;
}
export function decisionAnswer(value: unknown, snapshot: DecisionSnapshot): DecisionAnswer {
  return savedAnswer(value, snapshot, true) as DecisionAnswer;
}
function savedAnswer(value: unknown, snapshot: SavedSnapshot, decision: boolean): SavedAnswer {
  if (typeof value === "string") {
    if (value.length > 20000 || Buffer.byteLength(value, "utf8") > 60000) throw new Error("QUESTION_OUTPUT_INVALID");
    try { const parsed: unknown = JSON.parse(value); rejectDuplicateKeys(value); value = parsed; } catch { throw new Error("QUESTION_OUTPUT_INVALID"); }
  }
  if (!exact(value, ["summary", "observations", "nextChecks"]) || !narrative(value.summary, 600, decision, snapshot)
    || !Array.isArray(value.observations) || value.observations.length < 1 || value.observations.length > (decision ? 8 : 6)
    || value.observations.length !== snapshot.metrics.length || !Array.isArray(value.nextChecks) || value.nextChecks.length > 3) throw new Error("QUESTION_OUTPUT_INVALID");
  const observations = value.observations.map((item: unknown, index: number) => {
    if (!exact(item, ["metricId", "value", "text"]) || !narrative(item.text, 300, decision, snapshot)) throw new Error("QUESTION_OUTPUT_INVALID");
    const metric = snapshot.metrics.find(m => m.id === item.metricId);
    if (!metric || (decision && snapshot.metrics[index].id !== metric.id) || metric.status !== "ready" || typeof item.value !== "number" || item.value !== metric.value) throw new Error("QUESTION_OUTPUT_INVALID");
    return { metricId: metric.id, value: item.value, text: item.text };
  });
  if (new Set(observations.map(o => o.metricId)).size !== snapshot.metrics.length) throw new Error("QUESTION_OUTPUT_INVALID");
  const nextChecks = value.nextChecks.map((item: unknown) => {
    if (!exact(item, ["metricId", "text"]) || !snapshot.metrics.some(m => m.id === item.metricId) || !narrative(item.text, 300, decision, snapshot)) throw new Error("QUESTION_OUTPUT_INVALID");
    return { metricId: item.metricId as MetricIdV2, text: item.text };
  });
  return { summary: value.summary, observations, nextChecks };
}

export function questionModelProjection(snapshot: SavedSnapshot): string {
  const result = JSON.stringify({ timeZone: snapshot.timeZone, days: snapshot.days,
    metrics: snapshot.metrics.map(m => ({ id: m.id, label: m.label, value: m.value, definition: m.definition, timeField: m.timeField, dedupKey: m.dedupKey })) });
  // Original AIJ input field cap is 2000 characters. All facts/definitions remain;
  // record-level references stay in the immutable authorized snapshot, never sent externally.
  if (result.length > 2000 || Buffer.byteLength(result, "utf8") > 7000) throw new ServiceUnavailableException({ code: "QUESTION_INPUT_TOO_LARGE" });
  return result;
}
