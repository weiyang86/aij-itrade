import { HttpException, Injectable } from "@nestjs/common";
import type { ITradeEnterpriseContext, ITradeEnterpriseDirectory } from "@aij/contracts";
import type { ClientRequest } from "../../client-auth/client-auth.security";
import { resolveEnterpriseContext, resolveEnterpriseDirectory } from "./enterprise-context/enterprise-context";
import { ITradeEnterpriseRepository } from "./enterprise-repository";

@Injectable()
export class ITradeEnterpriseService {
  constructor(private readonly repository: ITradeEnterpriseRepository) {}

  private async read<T>(request: ClientRequest, action: "directory.read" | "context.read", build: (snapshot: Awaited<ReturnType<ITradeEnterpriseRepository["snapshot"]>>) => T, enterpriseId?: string): Promise<T> {
    let result: T;
    try { result = build(await this.repository.snapshot(request)); }
    catch (error) {
      if (error instanceof HttpException && [400, 401, 403].includes(error.getStatus())) await this.repository.audit(request, action, "denied", enterpriseId);
      throw error;
    }
    await this.repository.audit(request, action, "success", enterpriseId);
    return result;
  }

  directory(request: ClientRequest): Promise<ITradeEnterpriseDirectory> {
    return this.read(request, "directory.read", snapshot => resolveEnterpriseDirectory(snapshot, Date.now(), request.correlationId ?? null));
  }

  context(request: ClientRequest, enterpriseId: string): Promise<ITradeEnterpriseContext> {
    return this.read(request, "context.read", snapshot => resolveEnterpriseContext(snapshot, enterpriseId, Date.now(), request.correlationId ?? null), enterpriseId);
  }
}
