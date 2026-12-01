import { BadRequestException, Inject, Injectable } from "@nestjs/common";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import { marketingInput } from "../marketing-tasks/marketing-tasks.dto";
import { PlanGenerationEnterpriseQueryDto, PlanGenerationListDto, SavePlanGenerationDto, SubmitMarketingPlanGenerationDto } from "./marketing-plan-generation.dto";
import { ITRADE_PLAN_GENERATION_OWNER, type MarketingPlanGenerationOwnerPort } from "./owner.port";
import { serializePlanGenerationDetail, serializePlanGenerationExport, serializePlanGenerationPage } from "./serializer";

const id = (value: string) => {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]{1,128}$(?![\s\S])/.test(value)) throw new BadRequestException("Invalid marketing generation reference");
  return value;
};

/** Validation/composition only. Original owner alone gates, persists, audits and executes. */
@Injectable()
export class MarketingPlanGenerationService {
  constructor(@Inject(ITRADE_PLAN_GENERATION_OWNER) private readonly owner: MarketingPlanGenerationOwnerPort) {}
  async submit(request: ClientRequest, recordId: string, input: unknown) {
    id(recordId);
    return serializePlanGenerationDetail(await this.owner.submitFromPlan(request, recordId, marketingInput(SubmitMarketingPlanGenerationDto, input)));
  }
  async list(request: ClientRequest, recordId: string, input: unknown) {
    id(recordId);
    return serializePlanGenerationPage(await this.owner.listFromPlan(request, recordId, marketingInput(PlanGenerationListDto, input)));
  }
  async detail(request: ClientRequest, recordId: string, generationId: string, input: unknown) {
    id(recordId); id(generationId);
    return serializePlanGenerationDetail(await this.owner.detailFromPlan(request, recordId, generationId, marketingInput(PlanGenerationEnterpriseQueryDto, input)));
  }
  async refresh(request: ClientRequest, recordId: string, generationId: string, input: unknown) {
    id(recordId); id(generationId);
    return serializePlanGenerationDetail(await this.owner.refreshFromPlan(request, recordId, generationId, marketingInput(PlanGenerationEnterpriseQueryDto, input)));
  }
  async save(request: ClientRequest, recordId: string, generationId: string, input: unknown) {
    id(recordId); id(generationId);
    return serializePlanGenerationDetail(await this.owner.saveFromPlan(request, recordId, generationId, marketingInput(SavePlanGenerationDto, input)));
  }
  async exportVersion(request: ClientRequest, recordId: string, generationId: string, revision: string, input: unknown) {
    id(recordId); id(generationId);
    if (!/^[1-9][0-9]{0,3}$(?![\s\S])/.test(revision) || Number(revision) > 1000) throw new BadRequestException("Invalid result revision");
    return serializePlanGenerationExport(await this.owner.exportFromPlan(request, recordId, generationId, revision, marketingInput(PlanGenerationEnterpriseQueryDto, input)));
  }
}
