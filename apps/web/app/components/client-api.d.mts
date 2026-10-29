export class ClientRequestFailure extends Error {
  readonly status: number;
}
export function clientApi<T = unknown>(path: string, options?: RequestInit & { workspaceId?: string }): Promise<T>;
export function clientRequestMessage(error: unknown): string;
