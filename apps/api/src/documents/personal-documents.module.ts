import { Module } from "@nestjs/common";
import { ClientAuthModule } from "../client-auth/client-auth.module";
import { ClientWorkspacesModule } from "../client-workspaces/client-workspaces.module";
import { PluginRuntimeAccessModule } from "../plugin-runtime/plugin-runtime-access.module";
import { PersonalDocumentsController, PersonalDocumentNoStoreGuard } from "./personal-documents.controller";
import { PersonalDocumentsService } from "./personal-documents.service";

@Module({ imports: [ClientAuthModule, ClientWorkspacesModule, PluginRuntimeAccessModule], controllers: [PersonalDocumentsController],
  providers: [PersonalDocumentsService, PersonalDocumentNoStoreGuard] })
export class DocumentsModule {}
