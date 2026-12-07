import type { ChannelId } from "./contract";
import { LOCAL_CHANNEL_FIXTURE, type LocalConversation } from "./local-fixtures.v1";

type LocalScope = { localChannels?: boolean; enterprise: { id: string; synthetic?: boolean } | null; sessionKey: string; permissions: { view: boolean } };
export function localChannelsRequested(scope: LocalScope): boolean {
  return scope.localChannels === true && scope.enterprise?.synthetic === true && !!scope.enterprise.id && !!scope.sessionKey && scope.permissions.view;
}
/** The host grants the opt-in; the original owners must also have completed authorized reads. */
export function canBrowseLocalChannels(scope: LocalScope, access: { leadLoaded: boolean; configurationReady: boolean; denied: boolean }): boolean {
  return localChannelsRequested(scope) && access.leadLoaded && access.configurationReady && !access.denied;
}
export function filterLocalConversations(channel: ChannelId, query: string, unreviewedOnly: boolean): readonly LocalConversation[] {
  const needle = query.slice(0, 120).trim().toLocaleLowerCase();
  return LOCAL_CHANNEL_FIXTURE.conversations.filter(row => row.channel === channel && (!unreviewedOnly || row.unreviewed)
    && (!needle || [row.contact, row.company, row.market, row.email, row.product, row.subject, ...row.messages.map(message => message.text)]
      .some(value => value.toLocaleLowerCase().includes(needle))));
}
export function localChannelSummary(channel?: ChannelId) {
  const rows = LOCAL_CHANNEL_FIXTURE.conversations.filter(row => !channel || row.channel === channel);
  return { total: rows.length, unreviewed: rows.filter(row => row.unreviewed).length, messages: rows.reduce((sum, row) => sum + row.messages.length, 0) };
}
/** Browsing has no API, lead ID, write sink or persistent storage. Disposed handlers are inert. */
export function createLocalConversationBrowser(channel: ChannelId) {
  let state = { query: "", unreviewedOnly: false, selectedId: filterLocalConversations(channel, "", false)[0]?.id ?? "" };
  let active = true;
  const listeners = new Set<() => void>();
  const rows = () => filterLocalConversations(channel, state.query, state.unreviewedOnly);
  const update = (patch: Partial<typeof state>) => {
    if (!active) return;
    state = { ...state, ...patch };
    if (!rows().some(row => row.id === state.selectedId)) state = { ...state, selectedId: rows()[0]?.id ?? "" };
    for (const listener of listeners) listener();
  };
  return {
    getSnapshot: () => state,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    search(query: string) { update({ query: query.slice(0, 120) }); },
    filter(unreviewedOnly: boolean) { update({ unreviewedOnly }); },
    open(id: string) { if (rows().some(row => row.id === id)) update({ selectedId: id }); },
    resume() { active = true; },
    dispose() { active = false; listeners.clear(); },
  };
}
