// Extracted unchanged from this owner's importDocument (3f3cdab). Shared pure
// parser for generic and application-private imports; no file/storage owner copy.
import { BadRequestException } from "@nestjs/common";
import { createHash } from "node:crypto";
import type { ClientUploadFile } from "../../files/client-files.dto";
import { KnowledgeCsvError, parseKnowledgeCsv } from "./knowledge-csv-parser";

export function parseKnowledgeImport(file: ClientUploadFile | undefined) {
  if (!file || !Buffer.isBuffer(file.buffer) || file.size !== file.buffer.length || !file.size || file.size > 50 * 1024 ||
      typeof file.originalname !== "string") throw new BadRequestException("A UTF-8 knowledge file up to 50KiB is required");
  const leaf = file.originalname.replaceAll("\\", "/").split("/").at(-1) || "";
  // eslint-disable-next-line no-control-regex
  const sourceFilename = leaf.replace(/[\u0000-\u001f\u007f]/g, "").trim();
  if (!/\.(txt|md|csv)$/i.test(sourceFilename) || sourceFilename.length > 160) throw new BadRequestException("Only .txt, .md and .csv knowledge files are supported");
  const csv = /\.csv$/i.test(sourceFilename);
  const allowedMime = csv ? ["text/csv", "application/octet-stream", ""] : ["text/plain", "text/markdown", "application/octet-stream", ""];
  if (!allowedMime.includes(file.mimetype)) throw new BadRequestException("Knowledge file MIME type is not supported");
  let content: string;
  try { content = new TextDecoder("utf-8", { fatal: true }).decode(file.buffer); }
  catch { throw new BadRequestException("Knowledge file must use valid UTF-8"); }
  // eslint-disable-next-line no-control-regex
  if (!content.trim() || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(content)) throw new BadRequestException("Knowledge file contains invalid text");
  if (csv) {
    try { content = parseKnowledgeCsv(content); }
    catch (error) { if (error instanceof KnowledgeCsvError) throw new BadRequestException(error.message); throw error; }
  }
  return { content, sourceFilename, sourceChecksum: createHash("sha256").update(file.buffer).digest("hex") };
}
