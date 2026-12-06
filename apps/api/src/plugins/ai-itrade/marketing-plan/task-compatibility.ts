import { MarketingTaskDraftDto, marketingInput } from "../marketing-tasks/marketing-tasks.dto";

/** Separate from revision-sensitive request identities. Include every validated business field,
 * including complete brief/conversation and array order; task steps and metadata are not draft fields. */
function contentProjection(draft: MarketingTaskDraftDto): string {
  const d = marketingInput(MarketingTaskDraftDto, draft);
  return JSON.stringify([d.enterpriseId, d.product, d.markets, d.countries, d.languages, d.goal,
    d.outputMode ?? null, d.brief ? [d.brief.version, d.brief.audience, d.brief.sellingPoints,
      d.brief.channels, d.brief.conversation.map(answer => [answer.field, answer.text])] : null]);
}

export function marketingTaskContentUnchanged(source: MarketingTaskDraftDto, target: MarketingTaskDraftDto): boolean {
  return contentProjection(source) === contentProjection(target);
}
