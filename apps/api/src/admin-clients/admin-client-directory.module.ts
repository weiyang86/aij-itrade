import { Module } from "@nestjs/common";
import { RbacModule } from "../rbac/rbac.module";
import { AdminClientDirectoryController } from "./admin-client-directory.controller";
import { AdminClientDirectoryService } from "./admin-client-directory.service";

@Module({ imports: [RbacModule], controllers: [AdminClientDirectoryController], providers: [AdminClientDirectoryService] })
export class AdminClientDirectoryModule {}
