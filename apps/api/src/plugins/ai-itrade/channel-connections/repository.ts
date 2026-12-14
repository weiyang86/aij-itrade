import { Injectable } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import type { ChannelId } from "./contract";

export type ChannelConnectionRow = {
  id: string;
  projectId: string;
  enterpriseId: string;
  channel: string;
  publicConfig: string;
  secretsCipher: string | null;
  secretsIv: string | null;
  secretsTag: string | null;
  status: string;
  verifiedAt: Date | null;
  version: number;
  updatedByMemberId: string | null;
  createdAt: Date;
  updatedAt: Date;
};

@Injectable()
export class ChannelConnectionsRepository {
  listForEnterprise(tx: Prisma.TransactionClient, projectId: string, enterpriseId: string): Promise<ChannelConnectionRow[]> {
    return tx.iTradeEnterpriseChannelConnection.findMany({
      where: { projectId, enterpriseId },
      orderBy: [{ channel: "asc" }],
    });
  }

  listForProject(tx: Prisma.TransactionClient, projectId: string): Promise<ChannelConnectionRow[]> {
    return tx.iTradeEnterpriseChannelConnection.findMany({
      where: { projectId },
      orderBy: [{ enterpriseId: "asc" }, { channel: "asc" }],
    });
  }

  find(tx: Prisma.TransactionClient, projectId: string, enterpriseId: string, channel: ChannelId): Promise<ChannelConnectionRow | null> {
    return tx.iTradeEnterpriseChannelConnection.findUnique({
      where: { projectId_enterpriseId_channel: { projectId, enterpriseId, channel } },
    });
  }

  create(tx: Prisma.TransactionClient, data: {
    projectId: string; enterpriseId: string; channel: ChannelId; publicConfig: string;
    secretsCipher: string | null; secretsIv: string | null; secretsTag: string | null;
    status: string; updatedByMemberId: string;
  }): Promise<ChannelConnectionRow> {
    return tx.iTradeEnterpriseChannelConnection.create({
      data: {
        projectId: data.projectId, enterpriseId: data.enterpriseId, channel: data.channel,
        publicConfig: data.publicConfig, secretsCipher: data.secretsCipher, secretsIv: data.secretsIv,
        secretsTag: data.secretsTag, status: data.status, verifiedAt: null, version: 1,
        updatedByMemberId: data.updatedByMemberId,
      },
    });
  }

  async update(tx: Prisma.TransactionClient, row: ChannelConnectionRow, data: {
    publicConfig: string; secretsCipher: string | null; secretsIv: string | null; secretsTag: string | null;
    status: string; updatedByMemberId: string; expectedVersion: number;
  }): Promise<ChannelConnectionRow> {
    const result = await tx.iTradeEnterpriseChannelConnection.updateMany({
      where: { id: row.id, version: data.expectedVersion },
      data: {
        publicConfig: data.publicConfig, secretsCipher: data.secretsCipher, secretsIv: data.secretsIv,
        secretsTag: data.secretsTag, status: data.status, verifiedAt: null,
        version: { increment: 1 }, updatedByMemberId: data.updatedByMemberId,
      },
    });
    if (result.count !== 1) throw new Error("channel-connection-version-conflict");
    const next = await tx.iTradeEnterpriseChannelConnection.findUniqueOrThrow({ where: { id: row.id } });
    return next;
  }

  listEnterprises(tx: Prisma.TransactionClient, projectId: string): Promise<{ id: string; code: string; name: string; synthetic: boolean }[]> {
    return tx.iTradeEnterprise.findMany({
      where: { projectId, status: "active" },
      select: { id: true, code: true, name: true, synthetic: true },
      orderBy: [{ name: "asc" }, { id: "asc" }],
    });
  }
}
