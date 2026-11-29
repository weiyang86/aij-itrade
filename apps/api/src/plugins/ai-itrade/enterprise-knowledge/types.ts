/** Wire projections of the ORIGINAL knowledge owner; no second persistence model. */
export type KnowledgeDocument = Readonly<{
  id: string; workspaceId: string; documentCode: string; title: string; content: string;
  status: "active" | "inactive"; sourceFilename?: string | null; sourceChecksum?: string | null;
  createdAt: string; updatedAt: string;
}>;
export type KnowledgeDocumentInput = Pick<KnowledgeDocument, "documentCode" | "title" | "content">;
export type KnowledgeDocumentPatch = Partial<Pick<KnowledgeDocument, "title" | "content" | "status">> & { expectedUpdatedAt: string };
export type KnowledgePage<T> = Readonly<{ items: readonly T[]; total: number; page: number; pageSize: number }>;
export type KnowledgeEvidence = Readonly<{
  documentId: string; documentCode: string; title: string; excerpt: string; evidenceCoverage: number;
  /** Exact current owner version at retrieval; never fabricate it in the UI. */
  updatedAt: string;
  /** Original UTF-16 content offsets, end exclusive. CSV offsets address the parsed Row N text. */
  locations: readonly { start: number; end: number; text: string }[];
}>;
export type KnowledgeSearch = Readonly<{
  result: "EVIDENCE_FOUND" | "REFUSED"; refusalCode: "INSUFFICIENT_EVIDENCE" | null;
  evidenceCoverage: number; citations: readonly KnowledgeEvidence[];
}>;
export type KnowledgeSource = Readonly<{
  documentId: string; documentCode: string; title: string; content: string; excerpt: string;
  updatedAt: string; checksum: string; sourceState: "CURRENT";
  locations: readonly { start: number; end: number; text: string }[];
  questionId?: string;
}>;
export type KnowledgeQuestion = Readonly<{
  id: string; status: "queued" | "running" | "answered" | "refused" | "failed";
  answer: string | null; citations: readonly KnowledgeEvidence[];
  refusalCode: "INSUFFICIENT_EVIDENCE" | null; failureCode: string | null;
  idempotentReplay: boolean; createdAt: string; updatedAt: string;
}>;
export type KnowledgeQuestionSummary = Pick<KnowledgeQuestion, "id" | "status" | "createdAt" | "updatedAt"> & { query: string };
