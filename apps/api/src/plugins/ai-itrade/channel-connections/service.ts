import {
  BadRequestException, ConflictException, Inject, Injectable, ServiceUnavailableException, UnauthorizedException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { AdminRequest } from "../../../auth/auth.types";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import { PluginRuntimeAccessService } from "../../../plugin-runtime/plugin-runtime-access.service";
import { PrismaService } from "../../../prisma/prisma.service";
import { ITRADE_BUSINESS_ACCESS, type ITradeBusinessAccess } from "../marketing-tasks/business-access.port";
import { MarketingEnterpriseQueryDto } from "../marketing-tasks/marketing-tasks.dto";
import { leadInput } from "../leads/leads.dto";
import {
  CHANNEL_IDS, CHANNEL_LABELS, deriveStatus, emptyPresence, emptyPublic, mergeSecrets,
  parseEnterpriseChannelConnections, parsePublicConfig, parseSaveChannelConnection,
  presenceFromSecrets, type ChannelId, type ChannelSecrets, type ConnectionStatus,
  type EnterpriseChannelConnections, type ChannelConnectionView, type AdminChannelConnectionsSnapshot,
} from "./contract";
import { ChannelConnectionsRepository, type ChannelConnectionRow } from "./repository";
import { decryptSecrets, encryptSecrets, resolveChannelSecretsKey } from "./secrets";

function emptyQuery(q: unknown) {
  if (!q || typeof q !== "object" || Array.isArray(q) || Reflect.ownKeys(q).length) throw new BadRequestException("Invalid channel connections query");
}
function admin(r: AdminRequest) {
  if (!r.user?.id || r.user.id !== r.adminSession?.sub) throw new UnauthorizedException("Administrator session required");
}

@Injectable()
export class ChannelConnectionsService {
  constructor(
    private readonly repository: ChannelConnectionsRepository,
    private readonly prisma: PrismaService,
    @Inject(ITRADE_BUSINESS_ACCESS) private readonly access: ITradeBusinessAccess,
    private readonly config: ConfigService,
    private readonly plugins: PluginRuntimeAccessService,
  ) {}

  clientRead(request: ClientRequest, input: unknown): Promise<EnterpriseChannelConnections> {
    const q = leadInput(MarketingEnterpriseQueryDto, input);
    return this.access.run(request, "view", {
      enterpriseId: q.enterpriseId, kind: "marketing-task", event: "marketing-task.channel-connections",
    }, async scope => this.snapshotForEnterprise(scope.tx, scope.projectId, scope.enterpriseId));
  }

  clientSave(request: ClientRequest, body: unknown): Promise<EnterpriseChannelConnections> {
    let parsed;
    try { parsed = parseSaveChannelConnection(body); }
    catch { throw new BadRequestException("Invalid channel connection"); }
    return this.access.run(request, "operate", {
      enterpriseId: parsed.enterpriseId, kind: "marketing-task", event: "marketing-task.channel-connections-save",
    }, async scope => {
      const key = this.secretsKey();
      const before = await this.repository.find(scope.tx, scope.projectId, scope.enterpriseId, parsed.channel);
      const expected = before?.version ?? 0;
      if (expected !== parsed.expectedVersion) throw new ConflictException("Channel connection version conflict");

      const previousSecrets = before ? this.readSecrets(before, key, scope.projectId, scope.enterpriseId, parsed.channel) : null;
      const merged = mergeSecrets(parsed.channel, previousSecrets, parsed.secrets);
      const presence = presenceFromSecrets(parsed.channel, merged);
      const publicConfig = parsed.public;
      // Save alone never verifies — connected is reserved for a future real platform check.
      const status = deriveStatus(presence, publicConfig, parsed.channel, false);
      const aad = `${scope.projectId}:${scope.enterpriseId}:${parsed.channel}`;
      let secretsCipher: string | null = null, secretsIv: string | null = null, secretsTag: string | null = null;
      if (Object.keys(merged).length) {
        const encrypted = encryptSecrets(JSON.stringify(merged), key, aad);
        secretsCipher = encrypted.cipher; secretsIv = encrypted.iv; secretsTag = encrypted.tag;
      }

      const serializedPublic = JSON.stringify(publicConfig);
      if (before) {
        try {
          await this.repository.update(scope.tx, before, {
            publicConfig: serializedPublic, secretsCipher, secretsIv, secretsTag, status,
            updatedByMemberId: scope.memberId, expectedVersion: parsed.expectedVersion,
          });
        } catch {
          throw new ConflictException("Channel connection version conflict");
        }
      } else {
        await this.repository.create(scope.tx, {
          projectId: scope.projectId, enterpriseId: scope.enterpriseId, channel: parsed.channel,
          publicConfig: serializedPublic, secretsCipher, secretsIv, secretsTag, status,
          updatedByMemberId: scope.memberId,
        });
      }

      await scope.tx.auditLog.create({
        data: {
          module: "ai-itrade-business",
          action: "marketing-task.channel-connections-save",
          userId: scope.memberId,
          workspaceId: scope.workspaceId,
          method: "PUT",
          path: "/api/client/plugins/ai-itrade/channel-connections",
          status: "success",
          resourceType: "ai_itrade_enterprise_channel_connection",
          resourceId: `${scope.enterpriseId}:${parsed.channel}`,
          requestSummary: {
            correlationId: typeof request.correlationId === "string" ? request.correlationId : null,
            projectId: scope.projectId,
            enterpriseId: scope.enterpriseId,
            channel: parsed.channel,
            status,
            secretsPresent: presence,
          },
          ...(before ? {
            beforeData: {
              channel: before.channel, status: before.status, version: before.version,
              secretsConfigured: !!(before.secretsCipher),
            },
          } : {}),
          afterData: {
            channel: parsed.channel, status, version: expected + 1,
            secretsConfigured: Object.keys(merged).length > 0,
          },
        },
      });

      const snapshot = await this.snapshotForEnterprise(scope.tx, scope.projectId, scope.enterpriseId);
      return parseEnterpriseChannelConnections(snapshot);
    });
  }

  adminStatuses(request: AdminRequest, query: unknown): Promise<AdminChannelConnectionsSnapshot> {
    admin(request); emptyQuery(query);
    // Enterprises and channel rows are keyed by project_profile.id, not the configured project code.
    return this.prisma.$transaction(async tx => {
      const projectId = await this.plugins.projectId(tx);
      return this.adminStatusesWithTx(tx, projectId);
    });
  }

  async adminStatusesWithTx(tx: Parameters<ChannelConnectionsRepository["listEnterprises"]>[0], projectId: string): Promise<AdminChannelConnectionsSnapshot> {
    const enterprises = await this.repository.listEnterprises(tx, projectId);
    const rows = await this.repository.listForProject(tx, projectId);
    const byEnterprise = new Map<string, ChannelConnectionRow[]>();
    for (const row of rows) {
      const list = byEnterprise.get(row.enterpriseId) ?? [];
      list.push(row);
      byEnterprise.set(row.enterpriseId, list);
    }
    return {
      enterprises: enterprises.map(enterprise => ({
        enterpriseId: enterprise.id,
        code: enterprise.code,
        name: enterprise.name,
        synthetic: enterprise.synthetic,
        channels: CHANNEL_IDS.map(id => {
          const row = (byEnterprise.get(enterprise.id) ?? []).find(item => item.channel === id);
          if (!row) {
            return { id, label: CHANNEL_LABELS[id], status: "unconfigured" as const, updatedAt: null, configured: false };
          }
          const view = this.projectRow(row);
          return {
            id, label: CHANNEL_LABELS[id], status: view.status, updatedAt: view.updatedAt,
            configured: view.status !== "unconfigured",
          };
        }),
      })),
    };
  }

  private async snapshotForEnterprise(
    tx: Parameters<ChannelConnectionsRepository["listForEnterprise"]>[0],
    projectId: string,
    enterpriseId: string,
  ): Promise<EnterpriseChannelConnections> {
    const rows = await this.repository.listForEnterprise(tx, projectId, enterpriseId);
    const byChannel = new Map(rows.map(row => [row.channel, row]));
    return {
      enterpriseId,
      channels: CHANNEL_IDS.map(id => {
        const row = byChannel.get(id);
        return row ? this.projectRow(row) : this.emptyView(id);
      }),
    };
  }

  private emptyView(id: ChannelId): ChannelConnectionView {
    return {
      id, label: CHANNEL_LABELS[id], status: "unconfigured", version: 0, updatedAt: null, verifiedAt: null,
      public: emptyPublic(id), secrets: emptyPresence(id),
    };
  }

  private projectRow(row: ChannelConnectionRow): ChannelConnectionView {
    const channel = row.channel as ChannelId;
    if (!(CHANNEL_IDS as readonly string[]).includes(channel)) throw new ServiceUnavailableException("Channel connection unavailable");
    let publicConfig;
    try { publicConfig = parsePublicConfig(channel, JSON.parse(row.publicConfig)); }
    catch { throw new ServiceUnavailableException("Channel connection unavailable"); }
    const presence = row.secretsCipher
      ? this.presenceWithoutDecrypt(channel, row)
      : emptyPresence(channel);
    // Never treat stored status=connected unless verifiedAt is present (defense in depth).
    const verified = row.status === "connected" && row.verifiedAt !== null;
    const status: ConnectionStatus = verified ? "connected" : deriveStatus(presence, publicConfig, channel, false);
    return {
      id: channel, label: CHANNEL_LABELS[channel], status, version: row.version,
      updatedAt: row.updatedAt.toISOString(),
      verifiedAt: verified ? row.verifiedAt!.toISOString() : null,
      public: publicConfig,
      secrets: presence,
    };
  }

  /** Presence from ciphertext — decrypt only to know which fields exist; values never leave this method. */
  private presenceWithoutDecrypt(channel: ChannelId, row: ChannelConnectionRow): ReturnType<typeof emptyPresence> {
    if (!row.secretsCipher || !row.secretsIv || !row.secretsTag) return emptyPresence(channel);
    try {
      const secrets = this.readSecrets(row, this.secretsKey(), row.projectId, row.enterpriseId, channel);
      return presenceFromSecrets(channel, secrets);
    } catch {
      const presence = emptyPresence(channel) as Record<string, boolean>;
      for (const key of Object.keys(presence)) presence[key] = true;
      return presence as ReturnType<typeof emptyPresence>;
    }
  }

  private readSecrets(
    row: ChannelConnectionRow, key: Buffer, projectId: string, enterpriseId: string, channel: ChannelId,
  ): Partial<ChannelSecrets[ChannelId]> | null {
    if (!row.secretsCipher || !row.secretsIv || !row.secretsTag) return null;
    const plaintext = decryptSecrets(
      { cipher: row.secretsCipher, iv: row.secretsIv, tag: row.secretsTag },
      key,
      `${projectId}:${enterpriseId}:${channel}`,
    );
    const parsed = JSON.parse(plaintext) as Partial<ChannelSecrets[ChannelId]>;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new ServiceUnavailableException("Channel connection secrets unavailable");
    return parsed;
  }

  private secretsKey(): Buffer {
    const raw = this.config.get<string>("channelConnectionSecretsKey")
      ?? this.config.get<string>("AIJ_CHANNEL_CONNECTION_KEY")
      ?? process.env.AIJ_CHANNEL_CONNECTION_KEY;
    return resolveChannelSecretsKey(raw);
  }
}
