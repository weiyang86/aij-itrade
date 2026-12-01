import { BadRequestException } from "@nestjs/common";
import { importDto } from "../industry-catalog/industry-catalog.dto";
import type { CorrectionInput } from "./types";

export function correctionDto(raw: unknown): CorrectionInput {
  const keys = ["enterpriseId", "idempotencyKey", "expectedAttempt", "documentCode", "title", "content"];
  if (!raw || typeof raw !== "object" || Array.isArray(raw) || Object.keys(raw).length !== keys.length ||
      Object.keys(raw).some(k => !keys.includes(k))) throw new BadRequestException("Invalid catalog correction request");
  const r = raw as Record<string, unknown>;
  if (!Number.isSafeInteger(r.expectedAttempt) || Number(r.expectedAttempt) < 0 || Number(r.expectedAttempt) > 3) throw new BadRequestException("Invalid expected attempt");
  // Reuse the original transport limits, UTF-8 and idempotency-key contract. Selection
  // below only invokes that validator; corrections never change the original selection.
  const input = importDto({ enterpriseId: r.enterpriseId, idempotencyKey: r.idempotencyKey,
    documentCode: r.documentCode, title: r.title, content: r.content,
    format: "text", industry: "sample-industry-1", theme: "compliance" });
  if (input.format !== "text") throw new BadRequestException("Invalid correction format");
  return { enterpriseId: input.enterpriseId, idempotencyKey: input.idempotencyKey, expectedAttempt: Number(r.expectedAttempt),
    documentCode: input.documentCode, title: input.title, content: input.content };
}
