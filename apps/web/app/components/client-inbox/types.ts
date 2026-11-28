export type InboxFilter = "all" | "unread" | "read";
export type InboxSummary = Readonly<{ id: string; title: string; createdAt: string; readAt: string | null }>;
export type InboxMessage = InboxSummary & Readonly<{ body: string }>;
export type InboxPage = Readonly<{ items: readonly InboxSummary[]; total: number; page: number; pageSize: number }>;
/** Pass the original Client API (cookies/envelope/Origin contract remain its owner). */
export type InboxApi = <T = unknown>(path: string, options?: RequestInit) => Promise<T>;
export type ClientInboxProps = Readonly<{
  api: InboxApi;
  /** MUST change on member, namespace, project or session change; never a bearer token. */
  identityKey: string;
  readOnly?: boolean;
  onSessionExpired?: () => void;
}>;
export type InboxState = Readonly<{
  items: readonly InboxSummary[];
  total: number;
  page: number;
  pageSize: number;
  filter: InboxFilter;
  initialized: boolean;
  loading: boolean;
  opening: boolean;
  marking: boolean;
  selected: InboxMessage | null;
  error: string;
}>;
