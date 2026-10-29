import { Module } from "@nestjs/common";
import { ClientAuthModule } from "../client-auth/client-auth.module";
import { ClientWorkspaceContextController } from "./client-workspace-context.controller";
import { WorkspaceContextGuard } from "./workspace-context.guard";
import { WorkspaceContextService } from "./workspace-context.service";

@Module({
  imports: [ClientAuthModule],
  controllers: [ClientWorkspaceContextController],
  providers: [WorkspaceContextGuard, WorkspaceContextService]
})
export class ClientWorkspacesModule {}
