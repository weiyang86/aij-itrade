import type { Lead, LeadApi, LeadPage, LeadPermissions, LeadStatus } from "../leads/types";
import { createLeadController } from "../leads/state";

/** Presentation adapter only. The original lead controller owns reads, CAS and immutable history. */
export function createCommunicationController(options: { api: LeadApi; enterpriseId: string; permissions: LeadPermissions }) {
  const owner = createLeadController({ ...options, permissions: { ...options.permissions, export: false }, onExport: () => {} });
  let generation = 0;
  return {
    getSnapshot: owner.getSnapshot,
    subscribe: owner.subscribe,
    async start() {
      const turn = ++generation;
      await owner.start();
      const state = owner.getSnapshot();
      if (turn === generation && state.loaded && !state.error && !state.detail && state.page.items[0]) await owner.open(state.page.items[0].id);
    },
    dispose() { generation++; owner.dispose(); },
    list(page?: number, filter?: LeadStatus | "") {
      // Changing the result scope must never strand an unsaved draft.
      if (owner.getSnapshot().dirty) return Promise.resolve();
      return owner.list(page, filter);
    },
    open: owner.open,
    reload: owner.reload,
    save: owner.save,
    edit: owner.edit,
    discard() {
      const state = owner.getSnapshot();
      if (!state.detail || state.pending) return;
      owner.edit("status", state.detail.lead.status);
      owner.edit("note", state.detail.lead.note);
    },
  };
}
export type CommunicationController = ReturnType<typeof createCommunicationController>;

/** No server search contract exists. This function can only inspect the loaded page. */
export function filterLoadedLeads(page: LeadPage, query: string): Lead[] {
  const needle = query.slice(0, 120).trim().toLocaleLowerCase();
  return page.items.filter(lead => !needle || [lead.contactName, lead.company, lead.email, lead.phone, lead.message]
    .some(value => value.toLocaleLowerCase().includes(needle)));
}
export function noteInputError(note: string): string | null {
  if (note.length > 2000) return "草稿与跟进备注合计最多 2000 字。";
  // Same input boundary as the original lead owner; text is never interpreted as markup.
  // eslint-disable-next-line no-control-regex -- original lead contract rejects hidden controls.
  if (/[<>\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(note)) return "请移除尖括号或不可见控制字符后保存。";
  return null;
}
