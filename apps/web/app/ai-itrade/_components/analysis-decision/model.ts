export const analysisTabs = ["overview", "questions"] as const;
export type AnalysisTab = typeof analysisTabs[number];
export type AnalysisSelection = Readonly<{ active: AnalysisTab; visited: Readonly<Record<AnalysisTab, boolean>> }>;
export const initialAnalysisSelection: AnalysisSelection = { active: "overview", visited: { overview: true, questions: false } };

/** Fixed selectors only; mounting a slot does not create a question or run a model. */
export function selectAnalysisTab(state: AnalysisSelection, value: string): AnalysisSelection {
  if (value !== "overview" && value !== "questions") return state;
  return { active: value, visited: { ...state.visited, [value]: true } };
}
