"use client";

import type { ITradeEnterpriseContext, ITradeEnterpriseDirectory, ITradeHostContext, ITradeHostError, ITradeLoginInput, ITradeLoginResult } from "@aij/contracts";
import { ClientRequestFailure, clientApi } from "../../components/client-api.mjs";

export function hostError(error: unknown): ITradeHostError {
  const status = error instanceof ClientRequestFailure || (error instanceof Error && "status" in error) ? Number(error.status) : 503;
  return { code: status === 401 ? "SESSION_REQUIRED" : status === 403 ? "ACCESS_DENIED" : status === 404 ? "PLUGIN_UNAVAILABLE" : "HOST_UNAVAILABLE",
    message: status === 401 ? "请使用 AIJ 账号登录。" : status === 403 ? "当前账号没有此范围的访问权限。" : status === 404 ? "所需登录服务或插件尚未装载，请联系管理员。" : "服务未配置或暂不可用，请检查宿主配置后重试。", correlationId: error instanceof Error && "correlationId" in error && typeof error.correlationId === "string" ? error.correlationId : null };
}

export async function loadITradeClientContext(workspaceId: string, signal?: AbortSignal) {
  const correlationId = crypto.randomUUID();
  try { return await clientApi<ITradeHostContext>("/client/plugins/ai-itrade/context", { workspaceId, signal, headers: { "X-Correlation-Id": correlationId } }); }
  catch (error) { if (error instanceof Error) Object.assign(error, { correlationId }); throw error; }
}

async function enterpriseRead<T>(path: string) {
  const correlationId = crypto.randomUUID();
  try { return await clientApi<T>(path, { headers: { "X-Correlation-Id": correlationId } }); }
  catch (error) { if (error instanceof Error) Object.assign(error, { correlationId }); throw error; }
}

export function loadEnterpriseDirectory() { return enterpriseRead<ITradeEnterpriseDirectory>("/client/plugins/ai-itrade/enterprises"); }
export function loadEnterpriseContext(enterpriseId: string) {
  return enterpriseRead<ITradeEnterpriseContext>("/client/plugins/ai-itrade/enterprise-context?enterpriseId=" + encodeURIComponent(enterpriseId));
}

/** AIJ currently supports email/username, so phone remains explicitly unavailable. */
export async function loginITradeClient(input: ITradeLoginInput, configured: boolean): Promise<ITradeLoginResult> {
  if (!configured) return { authenticated: false, error: { code: "CLIENT_AUTH_NOT_CONFIGURED", message: "客户端登录服务尚未配置。", correlationId: null } };
  if (input.method !== "email") return { authenticated: false, error: { code: "LOGIN_METHOD_NOT_CONFIGURED", message: "手机号登录尚未配置。", correlationId: null } };
  let correlationId = crypto.randomUUID();
  try {
    const member = await clientApi<{ id: string }>("/client/auth/login", { method: "POST", body: JSON.stringify({ [input.method]: input.identifier.trim(), password: input.password }), headers: { "X-Correlation-Id": correlationId } });
    correlationId = crypto.randomUUID();
    const session = await clientApi<{ id: string }>("/client/auth/me", { headers: { "X-Correlation-Id": correlationId } });
    if (typeof member?.id !== "string" || !member.id || session?.id !== member.id) throw new Error("Client session was not established for this login");
    return { authenticated: true };
  } catch (error) {
    if (error instanceof Error) Object.assign(error, { correlationId });
    return { authenticated: false, error: error instanceof ClientRequestFailure && error.status === 429
      ? { code: "RATE_LIMITED", message: "请求较多，请稍后再试。", correlationId } : hostError(error) };
  }
}
