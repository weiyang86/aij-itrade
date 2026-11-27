import { HttpException, ServiceUnavailableException } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import { createHash } from "node:crypto";
import type { FileAuditInput } from "./file-audit-input";

export const FILE_AUDIT_UNAVAILABLE = "File access audit is unavailable";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const identity = /^(?:c[a-z0-9]{24}|[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/i;
const project = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;

export type FileAuditContext = Readonly<{
  action: FileAuditInput["action"];
  actorKind: FileAuditInput["actorKind"];
  actorId: string;
  projectId: string;
  correlationId: string;
  correlationIdHash?: string;
  resourceId: string | null;
  method: "GET" | "POST";
  path: "/api/client/files" | "/api/client/files/:id" | "/api/admin/files" | "/api/admin/files/:id";
}>;

function safeUuid(value: unknown): string | null {
  return typeof value === "string" && uuid.test(value) ? value : null;
}

/** Snapshot before the first await; never copy a request, query, body or extra input keys. */
export function fileAuditContext(input: FileAuditInput): FileAuditContext {
  if (!input) throw new ServiceUnavailableException(FILE_AUDIT_UNAVAILABLE);
  const { action, actorKind, actorId, projectId, correlationId, resourceId } = input;
  if ((action !== "upload" && action !== "list" && action !== "download")
    || (actorKind !== "client" && actorKind !== "admin")
    || typeof actorId !== "string" || !identity.test(actorId)
    || typeof projectId !== "string" || projectId.length > 48 || !project.test(projectId)) {
    throw new ServiceUnavailableException(FILE_AUDIT_UNAVAILABLE);
  }
  const base = actorKind === "client" ? "/api/client/files" : "/api/admin/files";
  return Object.freeze({
    action, actorKind, actorId, projectId,
    // UUIDs remain directly correlatable. Opaque core IDs use a digest so they
    // can be queried without persisting a token-shaped caller value verbatim.
    correlationId: safeUuid(correlationId) ?? "unavailable",
    ...(!safeUuid(correlationId) && typeof correlationId === "string" && /^[A-Za-z0-9][A-Za-z0-9._:-]{7,127}$/.test(correlationId)
      ? { correlationIdHash: createHash("sha256").update(correlationId).digest("hex") } : {}),
    resourceId: action === "list" ? null : safeUuid(resourceId),
    method: action === "upload" ? "POST" : "GET",
    path: action === "download" ? `${base}/:id` : base,
  });
}

const failures = {
  400: "invalid_request", 401: "access_denied", 403: "access_denied", 404: "file_not_found",
  405: "invalid_request", 406: "invalid_request", 408: "request_timeout", 409: "file_conflict",
  410: "file_not_found", 413: "invalid_request", 415: "invalid_request", 422: "invalid_request",
  429: "rate_limited", 500: "file_operation_failed", 502: "file_service_unavailable",
  503: "file_service_unavailable", 504: "file_service_unavailable",
} as const;

/** Never inspect exception message/response/cause/stack or arbitrary status properties. */
export function fileAuditFailure(error: unknown) {
  let status: unknown;
  try { if (error instanceof HttpException) status = error.getStatus(); }
  catch { /* An untrusted/overridden accessor is an unknown operation failure. */ }
  const httpStatus = typeof status === "number" && Object.hasOwn(failures, status)
    ? status as keyof typeof failures : 500;
  return { httpStatus, errorMessage: failures[httpStatus] };
}

function uploadedId(result: unknown): string | null {
  if (!result || typeof result !== "object" || Array.isArray(result)) return null;
  try {
    const property = Object.getOwnPropertyDescriptor(result, "id");
    // An upload result is a DTO, not a callback to arbitrary getters or a serialized payload.
    return property && "value" in property ? safeUuid(property.value) : null;
  } catch { return null; }
}

type FileAuditOutcome = { status: "success"; result: unknown } | { status: "failed"; error: unknown };

/** Pure projection into the project's existing AuditLog schema; no file/identity decisions. */
export function fileAuditRecord(context: FileAuditContext, outcome: FileAuditOutcome) {
  const failure = outcome.status === "failed" ? fileAuditFailure(outcome.error) : null;
  return {
    module: "files",
    action: context.action,
    status: outcome.status,
    resourceType: "client_file",
    resourceId: outcome.status === "success" && context.action === "upload"
      ? uploadedId(outcome.result) : context.resourceId,
    userId: context.actorKind === "admin" ? context.actorId : null,
    workspaceId: null,
    method: context.method,
    path: context.path,
    errorMessage: failure?.errorMessage ?? null,
    requestSummary: {
      correlationId: context.correlationId,
      ...(context.correlationIdHash ? { correlationIdHash: context.correlationIdHash } : {}),
      projectId: context.projectId,
      actorKind: context.actorKind,
      actorId: context.actorId,
      method: context.method,
      path: context.path,
      ...(failure ? { httpStatus: failure.httpStatus } : {}),
    },
  } satisfies Prisma.AuditLogUncheckedCreateInput;
}

export type FileAuditRecord = ReturnType<typeof fileAuditRecord>;
