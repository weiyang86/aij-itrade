/** Construct only in a controller from the trusted Guard principal and ConfigService. */
export type FileAuditInput = Readonly<{
  action: "upload" | "list" | "download";
  actorKind: "client" | "admin";
  actorId: string;
  projectId: string;
  correlationId?: string;
  resourceId?: string;
}>;
