export class ClientRequestFailure extends Error {
  constructor(status) { super("Client request failed"); this.status = status; }
}

export async function clientApi(path, options = {}) {
  const base = process.env.NEXT_PUBLIC_API_URL;
  if (!base) throw new ClientRequestFailure(503);
  const headers = new Headers(options.headers);
  if (options.body !== undefined && !headers.has("content-type")) headers.set("content-type", "application/json");
  if (options.workspaceId) headers.set("x-aij-workspace-id", options.workspaceId);
  const response = await fetch(base + path, {
    ...options,
    headers,
    credentials: "include",
    cache: "no-store",
    signal: options.signal ?? AbortSignal.timeout(8000)
  });
  if (!response.ok) throw new ClientRequestFailure(response.status);
  const body = await response.json();
  if (!body?.success) throw new ClientRequestFailure(503);
  return body.data;
}

export function clientRequestMessage(error) {
  const status = error instanceof ClientRequestFailure ? error.status : 503;
  if (status === 400) return "请检查输入内容后重试。";
  if (status === 401) return "登录已失效，请重新登录。";
  if (status === 403) return "当前账号无权访问此 Workspace 或执行该操作。";
  if (status === 404) return "记录已不存在，请刷新页面。";
  if (status === 409) return "操作与当前成员或角色状态冲突，请刷新后重试。";
  return "暂时无法连接服务，请稍后重试。";
}
