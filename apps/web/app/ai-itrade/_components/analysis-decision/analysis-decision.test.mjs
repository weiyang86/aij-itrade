import "../operating-workspace/native-loader.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
const { initialAnalysisSelection, selectAnalysisTab } = await import("./model.ts");

test("overview mounts first, a visited question slot stays mounted and invalid selectors cannot expand the portal", () => {
  assert.deepEqual(initialAnalysisSelection, { active: "overview", visited: { overview: true, questions: false } });
  const questions = selectAnalysisTab(initialAnalysisSelection, "questions");
  assert.equal(questions.active, "questions"); assert.deepEqual(questions.visited, { overview: true, questions: true });
  const returned = selectAnalysisTab(questions, "overview");
  assert.deepEqual(returned.visited, { overview: true, questions: true });
  for (const input of ["", "__proto__", "../../../admin", "q1", "run", "questions?run=true"]) assert.strictEqual(selectAnalysisTab(returned, input), returned);
  assert.equal(initialAnalysisSelection.visited.questions, false, "initial state is immutable across instances");
});

test("the portal renders only supplied slots, has keyboard tabs and cannot invoke a model or duplicate owners", () => {
  const source = readFileSync(new URL("./analysis-decision-workspace.tsx", import.meta.url), "utf8");
  assert.match(source, /selection.visited\[tab\]/); assert.match(source, /hidden=\{selection.active !== tab\}/);
  assert.match(source, /aria-controls/); assert.match(source, /ArrowLeft/); assert.match(source, /ArrowRight/); assert.match(source, /Home/); assert.match(source, /End/);
  assert.doesNotMatch(source, /fetch\(|localStorage|sessionStorage|\.create\(|\.submit\(|BusinessQuestionsPanel|createBusinessOverview/);
});
