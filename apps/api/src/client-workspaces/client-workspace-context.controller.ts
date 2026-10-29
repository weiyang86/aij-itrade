import { Controller, Get, Header, Req, UseGuards } from "@nestjs/common";
import type { ClientRequest } from "../client-auth/client-auth.security";
import { RequireClientWorkspacePermissions } from "./client-workspace-permission.decorator";
import { CLIENT_WORKSPACE_PERMISSION } from "./client-workspace-permissions";
import { WorkspaceContextGuard } from "./workspace-context.guard";

@Controller("client/workspaces")
export class ClientWorkspaceContextController {
  @Get("context")
  @Header("Cache-Control", "private, no-store")
  @RequireClientWorkspacePermissions(CLIENT_WORKSPACE_PERMISSION.contextRead)
  @UseGuards(WorkspaceContextGuard)
  getContext(@Req() request: ClientRequest) {
    return request.workspaceContext;
  }
}
