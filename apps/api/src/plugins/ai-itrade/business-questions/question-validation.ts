import { ServiceUnavailableException } from "@nestjs/common";
import type { MetricId, OverviewMetric } from "../business-overview/types";
import { QUESTIONS, type QuestionAnswer, type QuestionId, type QuestionSnapshot } from "./types";

const invalid = () => new ServiceUnavailableException({ code: "QUESTION_SNAPSHOT_INVALID" });
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const exact = (v: unknown, keys: string[]): v is Record<string, unknown> => object(v)
  && Object.keys(v).length === keys.length && keys.every(k => Object.hasOwn(v, k));
const text = (v: unknown, max: number): v is string => typeof v === "string" && !!v.trim() && v.length <= max;
const id = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_-]{1,128}$(?![\s\S])/.test(v);
const time = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(v)
  && Number.isFinite(Date.parse(v)) && new Date(v).toISOString() === v;
const claims = /[\p{Nd}]|收入|营收|利润|增长|增幅|效率|法律|合法|违法|合规结论|revenue|profit|growth|efficien|legal|lawful/iu;
function narrative(v: unknown, max: number): v is string {
  if (!text(v, max)) return false;
  if (/[\p{Nd}]/u.test(v)) return false;
  if (/\bfrom\b|\bto\b|起止.{0,12}相同|时间窗.{0,12}相同/iu.test(v)) return false;
  // A forbidden inference may be named only in an explicit disclaimer in the
  // same clause. Commas and contrast words cannot carry that negation forward.
  return v.split(/[。！？；，,;!?]/u).every(clause => {
    if (!claims.test(clause)) return true;
    const negative = /不代表|不等于|不构成|(?:不能|无法|不得|不可|不应)(?:据此)?(?:判断|推断|推算|推导|解读为|证明|得出|当作|视为|说明|用于跨期)/u.exec(clause);
    return !!negative && !/但是|然而|反而|实际|仍然|不过|却/u.test(clause)
      && !claims.test(clause.slice(0, negative.index));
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
  const definition = QUESTIONS[questionId];
  if (!definition || !exact(value, ["enterpriseId", "asOf", "from", "to", "timeZone", "days", "recordVisibility", "synthetic", "metrics", "sources", "sourceRecordIds"])
    || value.enterpriseId !== enterpriseId || value.days !== definition.days || value.timeZone !== "Asia/Shanghai"
    || !time(value.asOf) || !time(value.from) || !time(value.to) || value.asOf !== value.to
    || Date.parse(value.to) - Date.parse(value.from) !== definition.days * 86400000
    || !["enterprise", "own-or-assigned"].includes(String(value.recordVisibility)) || typeof value.synthetic !== "boolean"
    || !Array.isArray(value.metrics) || value.metrics.length !== definition.metricIds.length
    || !Array.isArray(value.sources) || value.sources.length > 10
    || !Array.isArray(value.sourceRecordIds) || value.sourceRecordIds.length > 500
    || !value.sourceRecordIds.every(id) || new Set(value.sourceRecordIds).size !== value.sourceRecordIds.length) throw invalid();
  const metrics: OverviewMetric[] = value.metrics.map((metric: unknown) => {
    if (!object(metric) || Object.keys(metric).some(k => !["id", "label", "value", "status", "reason", "definition", "timeField", "dedupKey"].includes(k))
      || !definition.metricIds.includes(metric.id as MetricId) || metric.status !== "ready"
      || !Number.isSafeInteger(metric.value) || (metric.value as number) < 0
      || !text(metric.label, 100) || !text(metric.definition, 800) || !text(metric.timeField, 160) || !text(metric.dedupKey, 160)
      || (metric.reason !== undefined && !text(metric.reason, 300))) throw invalid();
    return { id: metric.id as MetricId, label: metric.label, value: metric.value as number, status: "ready",
      definition: metric.definition, timeField: metric.timeField, dedupKey: metric.dedupKey,
      ...(metric.reason === undefined ? {} : { reason: metric.reason as string }) };
  });
  if (new Set(metrics.map(m => m.id)).size !== definition.metricIds.length) throw invalid();
  const sourceRecordIds = value.sourceRecordIds as string[];
  const sources = value.sources.map((source: unknown) => {
    if (!exact(source, ["id", "recordId", "kind", "title", "createdAt", "href", "metricId"])
      || typeof source.id !== "string" || !/^[A-Za-z0-9_:-]{1,256}$(?![\s\S])/.test(source.id) || !id(source.recordId) || !sourceRecordIds.includes(source.recordId)
      || !definition.metricIds.includes(source.metricId as MetricId) || !["marketing", "trade", "campaign"].includes(String(source.kind))
      || !text(source.title, 160) || !text(source.href, 1000) || !time(source.createdAt)
      || Date.parse(source.createdAt) < Date.parse(value.from as string) || Date.parse(source.createdAt) >= Date.parse(value.to as string)) throw invalid();
    return { id: source.id, recordId: source.recordId, kind: source.kind as "marketing" | "trade" | "campaign",
      title: source.title, createdAt: source.createdAt, href: source.href, metricId: source.metricId as MetricId };
  });
  const hasData = metrics.some(m => m.value! > 0);
  if (hasData !== (sourceRecordIds.length > 0) || (!hasData && sources.length > 0)) throw invalid();
  return { enterpriseId, asOf: value.asOf, from: value.from, to: value.to, timeZone: "Asia/Shanghai", days: definition.days,
    recordVisibility: value.recordVisibility as QuestionSnapshot["recordVisibility"], synthetic: value.synthetic,
    metrics, sources, sourceRecordIds: [...sourceRecordIds] };
}

/** No markdown extraction, coercion, extra keys or prose facts; numeric truth comes only from the snapshot. */
export function questionAnswer(value: unknown, snapshot: QuestionSnapshot): QuestionAnswer {
  if (typeof value === "string") {
    if (value.length > 20000 || Buffer.byteLength(value, "utf8") > 60000) throw new Error("QUESTION_OUTPUT_INVALID");
    try { const parsed: unknown = JSON.parse(value); rejectDuplicateKeys(value); value = parsed; } catch { throw new Error("QUESTION_OUTPUT_INVALID"); }
  }
  if (!exact(value, ["summary", "observations", "nextChecks"]) || !narrative(value.summary, 600)
    || !Array.isArray(value.observations) || value.observations.length < 1 || value.observations.length > 6
    || value.observations.length !== snapshot.metrics.length || !Array.isArray(value.nextChecks) || value.nextChecks.length > 3) throw new Error("QUESTION_OUTPUT_INVALID");
  const observations = value.observations.map((item: unknown) => {
    if (!exact(item, ["metricId", "value", "text"]) || !narrative(item.text, 300)) throw new Error("QUESTION_OUTPUT_INVALID");
    const metric = snapshot.metrics.find(m => m.id === item.metricId);
    if (!metric || metric.status !== "ready" || typeof item.value !== "number" || item.value !== metric.value) throw new Error("QUESTION_OUTPUT_INVALID");
    return { metricId: metric.id, value: item.value, text: item.text };
  });
  if (new Set(observations.map(o => o.metricId)).size !== snapshot.metrics.length) throw new Error("QUESTION_OUTPUT_INVALID");
  const nextChecks = value.nextChecks.map((item: unknown) => {
    if (!exact(item, ["metricId", "text"]) || !snapshot.metrics.some(m => m.id === item.metricId) || !narrative(item.text, 300)) throw new Error("QUESTION_OUTPUT_INVALID");
    return { metricId: item.metricId as MetricId, text: item.text };
  });
  return { summary: value.summary, observations, nextChecks };
}

export function questionModelProjection(snapshot: QuestionSnapshot): string {
  const result = JSON.stringify({ timeZone: snapshot.timeZone, days: snapshot.days,
    metrics: snapshot.metrics.map(m => ({ id: m.id, label: m.label, value: m.value, definition: m.definition, timeField: m.timeField, dedupKey: m.dedupKey })) });
  // Original AIJ input field cap is 2000 characters. All facts/definitions remain;
  // record-level references stay in the immutable authorized snapshot, never sent externally.
  if (result.length > 2000 || Buffer.byteLength(result, "utf8") > 7000) throw new ServiceUnavailableException({ code: "QUESTION_INPUT_TOO_LARGE" });
  return result;
}
