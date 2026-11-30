import { BadRequestException } from "@nestjs/common";
export const PDF_REJECTION_CODES = ["PDF_BYTES_LIMIT", "PDF_PAGE_LIMIT", "PDF_CHARACTER_LIMIT", "PDF_CONTENT_BYTES_LIMIT",
  "PDF_ENCRYPTED", "PDF_DAMAGED", "PDF_NO_TEXT", "PDF_TIMEOUT", "PDF_RESOURCE_LIMIT", "PDF_INVALID_FILE"] as const;
export type PdfRejectionCode = typeof PDF_REJECTION_CODES[number];
export class PdfRejection extends BadRequestException {
  constructor(readonly code: PdfRejectionCode) { super({ code, message: code }); }
}
