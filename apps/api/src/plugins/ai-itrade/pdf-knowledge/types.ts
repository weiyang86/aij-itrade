export type PdfPageRange = Readonly<{ page: number; start: number; end: number }>;
export type PdfFile = Readonly<{ id: string; originalName: string; mimeType: string; size: number; checksum: string }>;
export type PdfImportInput = Readonly<{ enterpriseId: string; fileAssetId: string; documentCode: string; title: string; idempotencyKey: string }>;
export type PdfImport = Readonly<{
  id: string; projectId: string; enterpriseId: string; workspaceId: string; memberId: string;
  file: PdfFile; documentId: string; documentCode: string; title: string; sourceRevision: number;
  parserVersion: string; pageCount: number; pages: readonly PdfPageRange[];
  actorMemberId: string; createdAt: string; idempotentReplay: boolean;
}>;
export type PdfSource = PdfImport & Readonly<{ content: string }>;
export type PdfImportPage = Readonly<{ items: readonly PdfImport[]; total: number; page: number; pageSize: number }>;
export type PdfLimits = Readonly<{ maxBytes: number; maxPages: number; maxCharacters: number; maxContentBytes: number }>;
export type PdfExtraction = Readonly<{ content: string; pages: readonly PdfPageRange[]; pageCount: number; parserVersion: string }>;
