/** Wire types mirror the server Controller contract; see server contract-sample.ts. */
export type PdfPageRange = Readonly<{ page: number; start: number; end: number }>;
export type PdfFile = Readonly<{ id: string; originalName: string; mimeType: string; size: number; checksum: string }>;
export type PdfUpload = Readonly<{ id: string; originalName: string; mimeType: string; size: number; status: string }>;
export type PdfImport = Readonly<{
  id: string; projectId: string; enterpriseId: string; workspaceId: string; memberId: string;
  file: PdfFile; documentId: string; documentCode: string; title: string; sourceRevision: number;
  parserVersion: string; pageCount: number; pages: readonly PdfPageRange[];
  actorMemberId: string; createdAt: string; idempotentReplay: boolean;
}>;
export type PdfSource = PdfImport & Readonly<{ content: string }>;
export type PdfImportPage = Readonly<{ items: readonly PdfImport[]; total: number; page: number; pageSize: number }>;
export type PdfCreateInput = Readonly<{ fileAssetId: string; documentCode: string; title: string; idempotencyKey: string }>;
export interface PdfKnowledgeApi {
  list(enterpriseId: string, page: number, pageSize: number, signal?: AbortSignal): Promise<PdfImportPage>;
  create(enterpriseId: string, input: PdfCreateInput, signal?: AbortSignal): Promise<PdfImport>;
  read(enterpriseId: string, id: string, signal?: AbortSignal): Promise<PdfImport>;
  source(enterpriseId: string, id: string, signal?: AbortSignal): Promise<PdfSource>;
}
export type PdfKnowledgeProps = Readonly<{
  api?: PdfKnowledgeApi;
  enterprise: { id: string; name: string } | null;
  sessionKey: string;
  memberId: string;
  permissions: { view: boolean; operate: boolean; manage: boolean };
  /** Original upload function; the host fences identity changes. Never a replacement file store. */
  upload?: (file: File) => Promise<PdfUpload>;
  /** Optional original own-FileAsset list, supplied by the host. Server still rechecks every ID. */
  existingFiles?: readonly PdfUpload[];
}>;
