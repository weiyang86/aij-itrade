import type { TradeFileDescriptor, TradeUpload } from "../trade-workbench/documents-types";

/** Exact B17 A serializer contract; original file, document and recognition owners stay unchanged. */
export type TradePdfDocumentType = "contract" | "invoice" | "packing-list" | "customs" | "other";
export type TradePdfRange = Readonly<{ page: number; start: number; end: number }>;
export type TradePdfFile = Readonly<{ id: string; originalName: string; mimeType: "application/pdf"; size: number; checksum: string }>;
export type TradePdfPreviewInput = Readonly<{ enterpriseId: string; fileAssetId: string; documentType: TradePdfDocumentType }>;
export type TradePdfCreateInput = TradePdfPreviewInput & Readonly<{ expectedChecksum: string; idempotencyKey: string }>;
export type TradePdfPreview = Readonly<{ content: string; file: TradePdfFile; documentType: TradePdfDocumentType;
  parserVersion: string; pageCount: number; pages: readonly TradePdfRange[] }>;
export type TradePdfSummary = Readonly<{ id: string; recordId: string; enterpriseId: string; sourceRevision: number;
  documentType: TradePdfDocumentType; file: TradePdfFile; parserVersion: string; pageCount: number; pages: readonly TradePdfRange[];
  createdAt: string; synthetic: boolean; idempotentReplay: boolean }>;
export type TradePdfDetail = TradePdfSummary & Readonly<{ content: string }>;
export type TradePdfPage = Readonly<{ items: readonly TradePdfSummary[]; total: number; page: number; pageSize: number }>;
export interface TradePdfImportApi {
  preview(input: TradePdfPreviewInput, signal?: AbortSignal): Promise<TradePdfPreview>;
  create(input: TradePdfCreateInput, signal?: AbortSignal): Promise<TradePdfSummary>;
  list(enterpriseId: string, page: number, pageSize: number, signal?: AbortSignal): Promise<TradePdfPage>;
  read(enterpriseId: string, id: string, signal?: AbortSignal): Promise<TradePdfSummary>;
  source(enterpriseId: string, id: string, signal?: AbortSignal): Promise<TradePdfDetail>;
}
export type TradePdfImportProps = Readonly<{
  enterprise: { id: string; name: string } | null;
  /** Host changes on identity/session change; enterprise is fenced separately. */
  identityKey: string;
  permissions: { view: boolean; operate: boolean };
  api?: TradePdfImportApi;
  recognitionReader?: Pick<import("../trade-workbench/recognition-types").TradeRecognitionApi, "list" | "detail">;
  /** Existing original /client/files upload port, fenced by the host. */
  upload?: TradeUpload;
  existingFiles?: readonly TradeFileDescriptor[];
  initialFile?: TradeFileDescriptor;
  initialDocumentType?: TradePdfDocumentType;
  /** Original trade-documents host owns recognition, review, history and reports. */
  onOpenRecord?: (recordId: string) => void;
}>;
