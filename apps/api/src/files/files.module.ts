import { Module } from "@nestjs/common";
import { LocalStorageAdapter } from "./local-storage.adapter";
import { FileContentService } from "./file-content.service";
import { StorageReaderRouter } from "./storage-reader-router";
import { STORAGE_READER, type StorageReaderPort } from "./storage-reader.port";

@Module({
  providers: [
    LocalStorageAdapter,
    { provide: STORAGE_READER, useExisting: LocalStorageAdapter },
    { provide: StorageReaderRouter, useFactory: (local: StorageReaderPort) => new StorageReaderRouter([["local", local]]), inject: [STORAGE_READER] },
    FileContentService
  ],
  exports: [LocalStorageAdapter, STORAGE_READER, StorageReaderRouter, FileContentService]
})
export class FilesModule {}
