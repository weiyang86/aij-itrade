export const SYSTEM_DOMAINS = ["trade-documents", "marketing-tasks", "files", "campaigns", "leads", "knowledge", "business-questions"] as const;
export type SystemDomain = typeof SYSTEM_DOMAINS[number];
export type SystemCitation = Readonly<{
  id: string; domain: SystemDomain; title: string; excerpt: string; href: string;
  source: string; savedAt?: string; uploadedAt?: string; operatedAt?: string; revision?: number;
  file?: Readonly<{ originalName: string; mimeType: string; size: number; status: string }>;
  synthetic: boolean;
}>;
export type SystemCoverage = Readonly<{ domain: SystemDomain; status: "searched" | "limited"; note?: string }>;
export type GeneralAnswer = Readonly<{
  status: "queued" | "running" | "succeeded" | "failed" | "unavailable";
  label: "一般知识，非本系统记录"; runId?: string; text?: string; code?: string;
}>;
export type SystemKnowledgeAnswer = Readonly<{
  systemStatus: "records" | "no_records" | "incomplete" | "not_rechecked";
  answer: string; citations: readonly SystemCitation[]; coverage: readonly SystemCoverage[];
  general?: GeneralAnswer;
}>;
export type SearchIntent = Readonly<{ personal: boolean; recent: boolean; uploaded: boolean; system: boolean; domains: readonly SystemDomain[]; terms: readonly string[]; from?: string; to?: string }>;
