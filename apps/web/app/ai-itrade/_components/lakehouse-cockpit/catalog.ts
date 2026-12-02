import data from "./catalog-data";

export type RuleId = "source" | "country" | "event";
export type GraphMode = "impact" | "atlas";
export type Topic = "all" | "compliance" | "market" | "operations";
export type CatalogTable = (typeof data.tables)[number];
export const layers = data.layers;
export const tables = data.tables;
export const relations = data.relations;
export const rules = data.rules;
export const tableById = new Map<string, CatalogTable>(tables.map(table => [table.id, table]));
export const ruleById = new Map(rules.map(rule => [rule.id, rule]));
export const topicLabels = { all: "全链路", compliance: "贸易合规", market: "海外市场", operations: "贸易经营" } as const;
export const businessRoutes = new Set<string>(["trade", "marketing", "communication", "analysis", "rag", "rag/compliance", "rag/market", "rag/operations"]);

export type Selection = { nodes: Set<string>; links: Set<number> };
/** Sorted DAG traversal, adapted from prototype lakeChain; metadata only. */
export function chain(target: string): Selection {
  const up = new Set([target]), down = new Set([target]), links = new Set<number>();
  for (const edge of [...relations].reverse()) if (up.has(edge.to)) { up.add(edge.from); links.add(edge.id); }
  for (const edge of relations) if (down.has(edge.from)) { down.add(edge.to); links.add(edge.id); }
  return { nodes: new Set([...up, ...down]), links };
}
export function casePath(id: RuleId): Selection {
  const path: readonly string[] = ruleById.get(id)!.path;
  return { nodes: new Set(path), links: new Set(relations.filter(edge =>
    path[tableById.get(edge.from)!.level] === edge.from && path[tableById.get(edge.to)!.level] === edge.to).map(edge => edge.id)) };
}
export function graphSelection(mode: GraphMode, id: RuleId, topic: Topic, focus: string): Selection | null {
  if (mode === "impact") return casePath(id);
  const selected = focus && tableById.has(focus) ? chain(focus) : null;
  if (topic === "all") return selected;
  const filtered = chain(data.filters[topic]);
  return selected ? { nodes: new Set([...selected.nodes].filter(node => filtered.nodes.has(node))),
    links: new Set([...selected.links].filter(edge => filtered.links.has(edge))) } : filtered;
}
export type Box = { left: number; right: number; top: number; height: number };
export function curveBetween(from: Box, to: Box, origin: { left: number; top: number }, impact: boolean, level: number) {
  const sx = from.right - origin.left, sy = from.top - origin.top + from.height * (impact ? .70 : .5);
  const ex = to.left - origin.left, ey = to.top - origin.top + to.height * (impact ? .70 : .5);
  const tangent = (ex - sx) * .48, offset = impact ? (level === 1 ? 19 : -19) : 0;
  return `M ${sx} ${sy} C ${sx + tangent} ${sy + offset}, ${ex - tangent} ${ey + offset}, ${ex} ${ey}`;
}
