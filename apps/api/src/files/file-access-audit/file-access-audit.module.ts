import { Module } from "@nestjs/common";
import { PrismaModule } from "../../prisma/prisma.module";
import { FileAccessAuditService } from "./file-access-audit.service";

// Only database-backed authenticated file APIs import this module. Generic
// storage-only FilesModule retains its original database-free dependency graph.
@Module({ imports: [PrismaModule], providers: [FileAccessAuditService], exports: [FileAccessAuditService] })
export class FileAccessAuditModule {}
