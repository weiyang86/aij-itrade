import type { InterfaceText } from "../business-overview/ui-text";
import { questions, type QuestionId } from "./types";

/** Preset question IDs own these UI titles; stored titles and arbitrary business content stay untouched. */
export function fixedQuestionTitle(t: InterfaceText, question: { questionId: string; title: string }): string {
  return Object.hasOwn(questions, question.questionId) ? t(questions[question.questionId as QuestionId].title) : question.title;
}
