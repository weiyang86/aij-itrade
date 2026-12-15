import type { SystemKnowledgeState } from "./state";
import type { SavedKnowledgeRun } from "./types";

export type SavedThread = { id: string; title: string; runs: SavedKnowledgeRun[] };
export type ConversationProject = { id: string; name: string };
export type ProjectPreferences = { projects: ConversationProject[]; runProjects: Record<string, string> };
export const emptyProjects = (): ProjectPreferences => ({ projects: [], runProjects: {} });
const validId = (value: unknown): value is string => typeof value === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(value);

export function savedThreads(value: unknown): SavedThread[] {
  if (!Array.isArray(value)) return [];
  const rows = new Map<string, SavedKnowledgeRun>();
  for (const row of value.slice(0, 60)) {
    if (!row || !validId(row.id) || !(row.parentId === null || validId(row.parentId)) ||
        typeof row.question !== "string" || !row.question.trim() || row.question.length > 500 ||
        typeof row.createdAt !== "string" || !Number.isFinite(Date.parse(row.createdAt))) continue;
    rows.set(row.id, { id: row.id, parentId: row.parentId, question: row.question, createdAt: row.createdAt });
  }
  const groups = new Map<string, SavedKnowledgeRun[]>();
  const ordered = [...rows.values()].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt) || a.id.localeCompare(b.id));
  for (const row of ordered) {
    let root = row.id;
    const seen = new Set([root]);
    while (true) {
      const parent = rows.get(root)?.parentId;
      if (!parent || !rows.has(parent) || seen.has(parent)) break;
      root = parent;
      seen.add(root);
    }
    const group = groups.get(root) ?? [];
    group.push(row);
    groups.set(root, group);
  }
  return [...groups].map(([id, runs]) => ({ id: `saved:${id}`, title: rows.get(id)!.question, runs }))
    .sort((a, b) => Date.parse(b.runs.at(-1)!.createdAt) - Date.parse(a.runs.at(-1)!.createdAt));
}

export function conversationRunIds(state: SystemKnowledgeState): string[] {
  return [...state.history.map(turn => turn.answer.chat?.runId), state.binding?.runId].filter(validId);
}

export function readProjects(key: string): ProjectPreferences {
  try {
    const saved = JSON.parse(window.localStorage.getItem(key) ?? "{}") as Partial<ProjectPreferences>;
    const projects = Array.isArray(saved.projects) ? saved.projects.filter(project =>
      project && validId(project.id) && typeof project.name === "string" && project.name.trim() && project.name.length <= 40).slice(0, 16) : [];
    const ids = new Set(projects.map(p => p.id));
    const runProjects = Object.fromEntries(Object.entries(saved.runProjects ?? {}).filter(([run, project]) => validId(run) && ids.has(project)).slice(-120));
    return { projects, runProjects };
  } catch { return emptyProjects(); }
}

export function moveRuns(preferences: ProjectPreferences, runIds: readonly string[], projectId: string): ProjectPreferences {
  const assignments = new Map(Object.entries(preferences.runProjects));
  for (const runId of runIds) {
    assignments.delete(runId);
    if (projectId) assignments.set(runId, projectId);
  }
  return { ...preferences, runProjects: Object.fromEntries([...assignments].slice(-120)) };
}

export function writeProjects(key: string, preferences: ProjectPreferences) {
  try { window.localStorage.setItem(key, JSON.stringify(preferences)); } catch { /* Keep preferences usable in memory. */ }
}

export function savedProject(preferences: ProjectPreferences, runs: readonly SavedKnowledgeRun[]): string {
  return [...runs].reverse().map(run => Object.hasOwn(preferences.runProjects, run.id) ? preferences.runProjects[run.id] : "").find(Boolean) ?? "";
}
