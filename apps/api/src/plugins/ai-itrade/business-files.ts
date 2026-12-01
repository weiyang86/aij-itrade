import { ForbiddenException, Injectable, NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { ModuleRef } from "@nestjs/core";
import { FileContentError, FileContentService } from "../../files/file-content.service";
import { clientFileAssetScope } from "../../files/client-files.service";
import type { BusinessScope } from "./business-access";

/** Composition adapter: FileAsset and the existing verified storage reader remain the only file truth. */
@Injectable()
export class ITradeBusinessFiles {
  constructor(private readonly config: ConfigService, private readonly modules: ModuleRef) {}

  private async asset(scope: BusinessScope, id: string) {
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(id)) throw new ForbiddenException();
    const rows = await scope.tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM public.file_asset WHERE id=${id} FOR SHARE`;
    if (rows.length !== 1) throw new NotFoundException({ code: "FILE_UNAVAILABLE" });
    const asset = await scope.tx.fileAsset.findFirst({ where: {
      ...clientFileAssetScope(this.config.getOrThrow<string>("projectId"), scope.memberId, id), uploaderId: scope.memberId,
    } });
    if (!asset) throw new ForbiddenException("File association denied");
    return asset;
  }

  private async bytes(asset: Parameters<FileContentService["read"]>[0]) {
    try { return await this.modules.get(FileContentService, { strict: false }).read(asset); }
    catch (error) {
      if (error instanceof FileContentError && error.code === "missing") throw new NotFoundException({ code: "FILE_UNAVAILABLE" });
      throw new ServiceUnavailableException("File content unavailable");
    }
  }

  async inspectForAttach(scope: BusinessScope, fileAssetId: string) {
    const asset = await this.asset(scope, fileAssetId);
    await this.bytes(asset);
    return { id: asset.id, originalName: asset.originalName, mimeType: asset.mimeType, size: asset.size, status: asset.status };
  }

  async readOwnForImport(scope: BusinessScope, fileAssetId: string,
    assertMetadata?: (asset: { mimeType: string; size: number; status: string }) => void) {
    const asset = await this.asset(scope, fileAssetId);
    assertMetadata?.(asset); // A stricter importing owner rejects oversized input before loading storage bytes.
    const bytes = await this.bytes(asset);
    // Storage I/O is not authority. Resolve the same original namespace/member
    // qualification again before returning content after an asynchronous read.
    const current = await this.asset(scope, fileAssetId);
    for (const key of ["id", "status", "mimeType", "size", "checksum", "projectId", "workspaceId", "pluginCode", "ownerType", "ownerId", "uploaderId"] as const) {
      if (current[key] !== asset[key]) throw new ForbiddenException("File association changed");
    }
    return { asset: { id: asset.id, originalName: asset.originalName, mimeType: asset.mimeType, size: asset.size,
      checksum: asset.checksum, status: asset.status }, bytes };
  }

  async download(scope: BusinessScope, recordId: string, fileAssetId: string) {
    const rows = await scope.tx.$queryRaw<{ owner_member_id: string }[]>`
      SELECT r.owner_member_id FROM public.ai_itrade_scoped_record r
      JOIN public.ai_itrade_trade_document d ON d.record_id=r.id
      WHERE r.id=${recordId} AND r.project_id=${scope.projectId} AND r.enterprise_id=${scope.enterpriseId}
        AND r.kind='trade-document' AND r.status='active' AND d.file_asset_id=${fileAssetId} AND d.source_mode='file'
      FOR SHARE OF r,d`;
    if (rows.length !== 1) throw new ForbiddenException("File association denied");
    const asset = await this.asset(scope, fileAssetId);
    return { bytes: await this.bytes(asset), mimeType: asset.mimeType, originalName: asset.originalName };
  }
}
