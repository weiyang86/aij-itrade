import type { Prisma } from "@prisma/client";
import type { ClientClaims } from "../../../client-auth/client-auth.security";
import type { ClientUploadFile } from "../../../files/client-files.dto";

/** Original-owner structures; deliberately no dependency on a business plugin. */
export type KnowledgeOwnerContext = {
  tx: Prisma.TransactionClient; projectId: string; enterpriseId: string; workspaceId: string; memberId: string;
  claims: ClientClaims; correlationId?: string; visibility: "own";
  /** Trusted composition only. Never deserialized from HTTP. The original owner
   * keeps questions/answers; the caller revalidates the current release in this transaction. */
  resolvePublishedSource?: (reference: KnowledgePublishedSource) => Promise<KnowledgePublishedVersion>;
  /** Trusted original-owner retrieval composition, never populated from HTTP. */
  resolveIndexedSource?: (reference: KnowledgeIndexedSource) => Promise<KnowledgeIndexedVersion>;
};
export type KnowledgeIndexedSource = Readonly<{
  mode: "chunk-lexical/v1"; indexId: string; indexVersion: number; sourceDigest: string;
  chunks: readonly Readonly<{ id: string; start: number; end: number }>[];
}>;
export type KnowledgeIndexedVersion = Readonly<{
  source: KnowledgePublishedVersion;
  ranges: readonly Readonly<{ start: number; end: number }>[];
}>;
export type KnowledgePublishedSource = Readonly<{
  publicationId: string; documentId: string; revision: number; sourceDigest: string; authorMemberId: string;
}>;
export type KnowledgePublishedVersion = Readonly<{
  documentId: string; documentCode: string; sourceRevision: number; sourceDigest: string;
  authorMemberId: string; title: string; content: string; savedAt: string;
}>;
export type KnowledgeDocument = Readonly<{
  id: string; workspaceId: string; documentCode: string; title: string; content: string;
  status: "active" | "inactive"; sourceFilename?: string | null; sourceChecksum?: string | null;
  createdAt: string; updatedAt: string;
}>;
export type KnowledgeDocumentInput = Pick<KnowledgeDocument, "documentCode" | "title" | "content">;
export type KnowledgeDocumentPatch = Partial<Pick<KnowledgeDocument, "title" | "content" | "status">> & { expectedUpdatedAt: string };
export type KnowledgeList = { page: number; pageSize: number; status: "active" | "inactive" | "all" };
export type KnowledgePage<T> = Readonly<{ items: readonly T[]; total: number; page: number; pageSize: number }>;
export type KnowledgeLocation = Readonly<{ start: number; end: number; text: string }>;
export type KnowledgeEvidence = Readonly<{
  documentId: string; documentCode: string; title: string; excerpt: string; evidenceCoverage: number;
  updatedAt: string; locations: readonly KnowledgeLocation[];
}>;
export type KnowledgeSearch = Readonly<{
  result: "EVIDENCE_FOUND" | "REFUSED"; refusalCode: "INSUFFICIENT_EVIDENCE" | null;
  evidenceCoverage: number; citations: readonly KnowledgeEvidence[];
}>;
export type KnowledgeSource = Readonly<{
  documentId: string; documentCode: string; title: string; content: string; excerpt: string;
  updatedAt: string; checksum: string; sourceState: "CURRENT"; locations: readonly KnowledgeLocation[]; questionId?: string;
}>;
export type KnowledgeQuestion = Readonly<{
  id: string; status: "queued" | "running" | "answered" | "refused" | "failed";
  answer: string | null; citations: readonly KnowledgeEvidence[]; refusalCode: "INSUFFICIENT_EVIDENCE" | null;
  failureCode: string | null; idempotentReplay: boolean; createdAt: string; updatedAt: string;
}>;
export type KnowledgeQuestionSummary = Pick<KnowledgeQuestion, "id" | "status" | "createdAt" | "updatedAt"> & { query: string };
export type KnowledgeDocumentVersion = Readonly<{
  documentId: string; revision: number; title: string; content: string; status: "active" | "inactive";
  sourceFilename: string | null; sourceChecksum: string | null; actorMemberId: string; createdAt: string;
}>;
export type KnowledgeSourceVersion = Readonly<{
  documentId: string; revision: number; updatedAt: string;
}>;
export type PreparedKnowledgeQuestion = Readonly<{
  questionId: string; query: string; evidence: KnowledgeSearch; sources: readonly KnowledgeSourceVersion[];
  aiRunId: string | null; runtimeJobId: string | null; promptVersion: string | null;
}>;
export type BindKnowledgeRun = { runId: string; jobId: string; promptVersion: string };
export type SettleKnowledgeQuestion = {
  runId: string; traceId: string; status: "answered" | "failed"; answer?: string; failureCode?: string;
};
/** Root extracts the original importDocument validation/CSV parser, without IO. */
export type ParseKnowledgeImport = (file: ClientUploadFile) => {
  content: string; sourceFilename: string; sourceChecksum: string;
};
