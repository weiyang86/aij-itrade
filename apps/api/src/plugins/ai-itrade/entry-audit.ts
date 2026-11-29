import type { BusinessAction } from './business-access/types';

/** Server route metadata only; neither body nor headers can set these descriptors. */
export const ITRADE_ENTRY_AUDIT = 'itrade:entry-audit';
export type ITradeEntryAudit = { kind: 'marketing-task' | 'trade-document' | 'business-question' | 'enterprise-knowledge'; action: BusinessAction; event: string };
const routes = new WeakMap<object, ITradeEntryAudit>();
const failed = new WeakSet<object>();
export function rememberEntryAudit(request: object, descriptor: ITradeEntryAudit | undefined) {
  if (descriptor) routes.set(request, Object.freeze({ ...descriptor }));
}
export const entryAudit = (request: object) => routes.get(request);
export const failureAudited = (request: object) => failed.has(request);
export const markFailureAudited = (request: object) => { failed.add(request); };
