import { Module } from "@nestjs/common";
import { LocalStorageAdapter } from "./local-storage.adapter";
import { FileContentService } from "./file-content.service";
import { STORAGE_READER } from "./storage-reader.port";

@Module({
  providers: [LocalStorageAdapter, { provide: STORAGE_READER, useExisting: LocalStorageAdapter }, FileContentService],
  exports: [LocalStorageAdapter, STORAGE_READER, FileContentService]
})
export class FilesModule {}
