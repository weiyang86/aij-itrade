import { Injectable, ServiceUnavailableException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { Prisma } from "@prisma/client";

/** Core audit context: trusted deployment identity, independent of plugin installation. */
@Injectable()
export class AuditProjectContext {
  private readonly projectCode: string;

  constructor(runtime: ConfigService) {
    this.projectCode = runtime.getOrThrow<string>("projectId") + "-" + runtime.getOrThrow<string>("environment");
  }

  async projectId(tx: Prisma.TransactionClient): Promise<string> {
    const project = await tx.projectProfile.findFirst({
      where: { code: this.projectCode, status: "active", deletedAt: null, organization: { status: "active", deletedAt: null } },
      select: { id: true }
    });
    if (!project) throw new ServiceUnavailableException("Audit project context unavailable");
    return project.id;
  }
}
