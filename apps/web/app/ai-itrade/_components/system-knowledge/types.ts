export type SystemDomain = "trade-documents" | "marketing-tasks" | "files" | "campaigns" | "leads" | "knowledge" | "business-questions";
export type SystemCitation = Readonly<{
  id: string; domain: SystemDomain; title: string; excerpt: string; href: string; source: string;
  savedAt?: string; uploadedAt?: string; operatedAt?: string; revision?: number; synthetic: boolean;
  file?: Readonly<{ originalName: string; mimeType: string; size: number; status: string }>; citationId?: string;
}>;
export type GeneralAnswer = Readonly<{ status: "queued" | "running" | "succeeded" | "failed" | "unavailable";
  label: "一般知识，非本系统记录"; runId?: string; text?: string; code?: string }>;
export type SystemKnowledgeAnswer = Readonly<{
  systemStatus: "records" | "no_records" | "incomplete" | "not_rechecked";
  answer: string; citations: readonly SystemCitation[];
  coverage: readonly Readonly<{ domain: SystemDomain; status: "searched" | "limited"; note?: string }>[];
  general?: GeneralAnswer;
  chat?: Readonly<{ status: GeneralAnswer["status"]; runId?: string; code?: string; citationIds?: readonly string[]; basis: "sources" | "general" }>;
}>;
export type SystemConversation = Readonly<{
  history?: readonly Readonly<{ role: "user" | "assistant"; content: string }>[];
  continuation?: Readonly<{ runId?: string; sources?: readonly Readonly<{ domain: SystemDomain; id: string }>[] }>;
}>;
export interface SystemKnowledgeApi {
  query(enterpriseId: string, query: string, requestKey: string, signal?: AbortSignal, conversation?: SystemConversation): Promise<SystemKnowledgeAnswer>;
  read(enterpriseId: string, runId: string, signal?: AbortSignal): Promise<SystemKnowledgeAnswer>;
  /** Consume the original host fence receipt at the last UI delivery boundary. */
  deliver(value: SystemKnowledgeAnswer, sink: (value: SystemKnowledgeAnswer) => void): void;
}
export type SystemKnowledgeProps = Readonly<{
  api: SystemKnowledgeApi; enterprise: { id: string; name: string; synthetic?: boolean } | null;
  sessionKey: string;
  permissions: { view: boolean; query: boolean; operate: boolean; aiExecute: boolean; aiRead: boolean };
}>;
