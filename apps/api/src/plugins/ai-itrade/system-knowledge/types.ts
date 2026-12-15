export const SYSTEM_DOMAINS = ["trade-documents", "marketing-tasks", "files", "campaigns", "leads", "knowledge", "business-questions"] as const;
export type SystemDomain = typeof SYSTEM_DOMAINS[number];
export type SystemCitation = Readonly<{
  id: string; domain: SystemDomain; title: string; excerpt: string; href: string;
  source: string; savedAt?: string; uploadedAt?: string; operatedAt?: string; revision?: number;
  file?: Readonly<{ originalName: string; mimeType: string; size: number; status: string }>;
  synthetic: boolean; citationId?: string;
}>;
export type SystemCoverage = Readonly<{ domain: SystemDomain; status: "searched" | "limited"; note?: string }>;
export type GeneralAnswer = Readonly<{
  status: "queued" | "running" | "succeeded" | "failed" | "unavailable";
  label: "一般知识，非本系统记录"; runId?: string; text?: string; code?: string;
}>;
export type SystemKnowledgeAnswer = Readonly<{
  systemStatus: "records" | "no_records" | "incomplete" | "not_rechecked";
  answer: string; citations: readonly SystemCitation[]; coverage: readonly SystemCoverage[];
  lookup?: "lead-contact";
  general?: GeneralAnswer;
  chat?: Readonly<{ status: GeneralAnswer["status"]; runId?: string; code?: string; citationIds?: readonly string[]; basis: "sources" | "general" }>;
}>;
export type SystemHistoryMessage = Readonly<{ role: "user" | "assistant"; content: string }>;
export type SystemSourceSelector = Readonly<{ domain: SystemDomain; id: string }>;
/** Server-only authorization references, stored in the ORIGINAL Run input. Never returned as public citations. */
export type SystemSourceReference = Readonly<{ citationId: string; kind: "private" | "shared" | "unified";
  documentId: string; sourceRevision?: number; sourceDigest?: string; authorMemberId?: string; publicationId?: string; query?: string }>;
export type SystemSearchResult = Readonly<{ citations: readonly SystemCitation[]; coverage: readonly SystemCoverage[]; references: readonly SystemSourceReference[] }>;
export type SearchIntent = Readonly<{ personal: boolean; recent: boolean; uploaded: boolean; system: boolean; domains: readonly SystemDomain[]; terms: readonly string[]; from?: string; to?: string }>;
