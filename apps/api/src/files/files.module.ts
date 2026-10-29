import { Module } from "@nestjs/common";
import { LocalStorageAdapter } from "./local-storage.adapter";
import { FileContentService } from "./file-content.service";

@Module({ providers: [LocalStorageAdapter, FileContentService], exports: [LocalStorageAdapter, FileContentService] })
export class FilesModule {}
