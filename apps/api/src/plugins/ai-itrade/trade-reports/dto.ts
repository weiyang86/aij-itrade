import { BadRequestException } from "@nestjs/common";
import { identifier, parseQuery } from "../trade-documents/dto";
export { identifier, enterpriseSelection } from "../trade-documents/dto";

/** Reuse B6 selectors and pagination, reject all body snapshot/owner/project/file fields. */
export function parseCreateReport(value: unknown) {
  const invalid = (): never => { throw new BadRequestException({ code: "TRADE_REPORT_INPUT_INVALID" }); };
  if (!value || typeof value !== "object" || Array.isArray(value)
    || Object.keys(value).some(key => !["enterpriseId", "sourceRevision"].includes(key))) return invalid();
  const body = value as Record<string, unknown>;
  if (typeof body.sourceRevision !== "number" || !Number.isSafeInteger(body.sourceRevision)
    || body.sourceRevision < 1 || body.sourceRevision > 2_147_483_647) return invalid();
  return { enterpriseId: identifier(body.enterpriseId), sourceRevision: body.sourceRevision };
}
export const parseReportQuery = parseQuery;
