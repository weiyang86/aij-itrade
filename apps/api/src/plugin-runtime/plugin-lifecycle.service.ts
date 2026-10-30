import { BadRequestException, ConflictException, Injectable, NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Prisma } from "@prisma/client";
import { comparePluginVersions } from "./plugin-manifest";
import { PluginCatalog } from "./plugin-catalog";
import { PLUGIN_MANAGEMENT_PERMISSION } from "../../../../scripts/plugin-policy.cjs";
import { PrismaService } from "../prisma/prisma.service";
import { ManagementAccessService } from "../rbac/management-access.service";

const actions = ["install", "upgrade", "enable", "disable"] as const;
export type PluginLifecycleAction = typeof actions[number];
const validCode = (code: string) => /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(code);

@Injectable()
export class PluginLifecycleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: ManagementAccessService,
    private readonly runtime: ConfigService,
    private readonly catalog: PluginCatalog
  ) {}

  private async projectId(tx: Prisma.TransactionClient): Promise<string> {
    const projectCode = this.runtime.getOrThrow<string>("projectId") + "-" + this.runtime.getOrThrow<string>("environment");
    const project = await tx.projectProfile.findFirst({
      where: { code: projectCode, status: "active", deletedAt: null, organization: { status: "active", deletedAt: null } },
      select: { id: true }
    });
    if (!project) throw new ServiceUnavailableException("Active project context unavailable");
    return project.id;
  }

  private trusted(pluginCode: string, requestedVersion?: string) {
    if (!validCode(pluginCode)) throw new BadRequestException("Invalid plugin code");
    const registration = this.catalog.get(pluginCode);
    const version = registration.manifest.version;
    if (requestedVersion !== undefined && requestedVersion !== version) throw new BadRequestException("Requested plugin version is not in the trusted catalog");
    return registration;
  }

  private async lock(tx: Prisma.TransactionClient, projectId: string, pluginCode: string) {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"plugin-lifecycle:" + projectId + ":" + pluginCode}))`;
  }

  private async operation(tx: Prisma.TransactionClient, installation: { id: string; pluginCode: string; version: string }, action: PluginLifecycleAction, owner: string, operatorId: string, at: Date) {
    await tx.pluginOperation.create({ data: {
      installationId: installation.id, action, version: installation.version, owner,
      status: "succeeded", operatorId, startedAt: at, finishedAt: at
    } });
  }

  private async audit(tx: Prisma.TransactionClient, operatorId: string, installationId: string, action: PluginLifecycleAction, correlationId?: string) {
    await this.access.audit(tx, operatorId, installationId, action, "plugin-runtime", "plugin-installation", correlationId, ["pluginCode", "version", "status"]);
  }

  private write(pluginCode: string, requestedVersion: string | undefined, operatorId: string, correlationId: string | undefined,
    action: PluginLifecycleAction) {
    if (!actions.includes(action)) throw new BadRequestException("Unsupported plugin lifecycle action");
    return this.access.write(operatorId, [PLUGIN_MANAGEMENT_PERMISSION], async (tx, actor) => {
      const registration = this.trusted(pluginCode, requestedVersion);
      const projectId = await this.projectId(tx);
      await this.lock(tx, projectId, pluginCode);
      const key = { projectId_pluginCode: { projectId, pluginCode } };
      const current = await tx.pluginInstallation.findUnique({ where: key });
      const now = new Date();
      let result;
      if (action === "install") {
        if (current?.status === "enabled") throw new ConflictException("Disable the plugin before reinstalling");
        if (current?.status === "installed") {
          if (current.version !== registration.manifest.version) throw new ConflictException("Use upgrade for an installed plugin version change");
          return this.public(current);
        }
        result = current
          ? await tx.pluginInstallation.update({ where: { id: current.id }, data: { version: registration.manifest.version, owner: registration.owner, status: "installed", installedAt: current.installedAt ?? now, failureReason: null } })
          : await tx.pluginInstallation.create({ data: { projectId, pluginCode, version: registration.manifest.version, owner: registration.owner, status: "installed", installedAt: now } });
      } else {
        if (!current) throw new NotFoundException("Plugin installation not found");
        if (action === "upgrade") {
          if (current.status !== "installed") throw new ConflictException("Plugin must be installed and disabled before upgrade");
          if (comparePluginVersions(registration.manifest.version, current.version) <= 0) throw new ConflictException("Upgrade must select a newer trusted version");
          result = await tx.pluginInstallation.update({ where: { id: current.id }, data: { version: registration.manifest.version, owner: registration.owner, failureReason: null } });
        } else if (action === "enable") {
          if (current.status === "enabled") return this.public(current);
          if (current.status !== "installed") throw new ConflictException("Only an installed plugin can be enabled");
          result = await tx.pluginInstallation.update({ where: { id: current.id }, data: { status: "enabled", enabledAt: now, disabledAt: null, failureReason: null } });
        } else {
          if (current.status === "installed") return this.public(current);
          if (current.status !== "enabled") throw new ConflictException("Only an enabled plugin can be disabled");
          result = await tx.pluginInstallation.update({ where: { id: current.id }, data: { status: "installed", disabledAt: now } });
        }
      }
      await this.operation(tx, result, action, registration.owner, actor.id, now);
      await this.audit(tx, actor.id, result.id, action, correlationId);
      return this.public(result);
    });
  }

  private public(record: { id: string; projectId: string; pluginCode: string; version: string; owner: string; status: string; installedAt: Date | null; enabledAt: Date | null; disabledAt: Date | null; updatedAt: Date }) {
    return { id: record.id, projectId: record.projectId, pluginCode: record.pluginCode, version: record.version, owner: record.owner,
      status: record.status, installedAt: record.installedAt, enabledAt: record.enabledAt, disabledAt: record.disabledAt, updatedAt: record.updatedAt };
  }

  install(pluginCode: string, version: string, operatorId: string, correlationId?: string) { return this.write(pluginCode, version, operatorId, correlationId, "install"); }
  upgrade(pluginCode: string, version: string, operatorId: string, correlationId?: string) { return this.write(pluginCode, version, operatorId, correlationId, "upgrade"); }
  enable(pluginCode: string, operatorId: string, correlationId?: string) { return this.write(pluginCode, undefined, operatorId, correlationId, "enable"); }
  disable(pluginCode: string, operatorId: string, correlationId?: string) { return this.write(pluginCode, undefined, operatorId, correlationId, "disable"); }

  async list() {
    if (!(await this.prisma.readiness()).ready) throw new ServiceUnavailableException("Plugin management unavailable");
    try {
      return await this.prisma.$transaction(async tx => {
        const projectId = await this.projectId(tx);
        const installations = await tx.pluginInstallation.findMany({ where: { projectId }, orderBy: [{ pluginCode: "asc" }] });
        return { available: this.catalog.list(), installations: installations.map(row => this.public(row)) };
      }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, maxWait: 2000, timeout: 3000 });
    } catch { throw new ServiceUnavailableException("Plugin management unavailable"); }
  }
}
