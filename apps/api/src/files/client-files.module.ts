import { Module } from "@nestjs/common";
import { ClientAuthModule } from "../client-auth/client-auth.module";
import { FilesModule } from "./files.module";
import { ClientFilesController } from "./client-files.controller";
import { ClientFilesService } from "./client-files.service";
import { FileAccessAuditModule } from "./file-access-audit/file-access-audit.module";

@Module({ imports: [ClientAuthModule, FilesModule, FileAccessAuditModule], controllers: [ClientFilesController], providers: [ClientFilesService] })
export class ClientFilesModule {}
