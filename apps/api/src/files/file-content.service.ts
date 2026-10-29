import { Injectable } from "@nestjs/common";
import { createHash } from "node:crypto";
import { LocalStorageAdapter, LocalStorageError } from "./local-storage.adapter";

export class FileContentError extends Error {
  constructor(readonly code: "missing" | "corrupt" | "unavailable") {
    super(code);
    this.name = "FileContentError";
  }
}

@Injectable()
export class FileContentService {
  constructor(private readonly storage: LocalStorageAdapter) {}

  async read(asset: { objectKey: string | null; size: number; checksum: string | null }): Promise<Buffer> {
    if (!asset.objectKey || !asset.checksum) throw new FileContentError("corrupt");
    let bytes: Buffer;
    try { bytes = await this.storage.read(asset.objectKey); }
    catch (error) {
      if (error instanceof LocalStorageError && error.code === "OBJECT_MISSING") throw new FileContentError("missing");
      throw new FileContentError("unavailable");
    }
    if (bytes.length !== asset.size || createHash("sha256").update(bytes).digest("hex") !== asset.checksum) {
      throw new FileContentError("corrupt");
    }
    return bytes;
  }
}
