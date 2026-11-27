import { Inject, Injectable, ServiceUnavailableException } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import type { FileAuditInput } from "./file-audit-input";
import { FILE_AUDIT_UNAVAILABLE, fileAuditContext, fileAuditRecord, type FileAuditRecord } from "./file-audit-record";

/** Minimal port for tests; production DI uses only the project's existing PrismaService. */
export type FileAuditLogPort = {
  auditLog: { create(args: { data: FileAuditRecord }): PromiseLike<unknown> };
};

@Injectable()
export class FileAccessAuditService {
  constructor(@Inject(PrismaService) private readonly prisma: FileAuditLogPort) {}

  private async persist(data: FileAuditRecord): Promise<void> {
    try { await this.prisma.auditLog.create({ data }); }
    catch { throw new ServiceUnavailableException(FILE_AUDIT_UNAVAILABLE); }
  }

  /** Caller must await this before sending response bytes. The operation may already have
   * happened if auditing fails: this is not a transaction with file metadata or storage.
   */
  async execute<T>(input: FileAuditInput, operation: () => Promise<T>): Promise<T> {
    const context = fileAuditContext(input);
    let result: T;
    try { result = await operation(); }
    catch (error) {
      await this.persist(fileAuditRecord(context, { status: "failed", error }));
      throw error;
    }
    // Keep this outside the operation catch: an audit failure must not trigger a second log.
    await this.persist(fileAuditRecord(context, { status: "success", result }));
    return result;
  }
}
