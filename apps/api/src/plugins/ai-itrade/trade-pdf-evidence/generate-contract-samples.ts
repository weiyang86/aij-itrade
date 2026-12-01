import "reflect-metadata";
import { ConflictException, ForbiddenException, NotFoundException, ServiceUnavailableException, UnauthorizedException, UnprocessableEntityException, type ArgumentsHost, type CallHandler, type ExecutionContext } from "@nestjs/common";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { lastValueFrom, of } from "rxjs";
import { TransformInterceptor } from "../../../common/interceptors/transform.interceptor";
import { ITradeExceptionFilter } from "../ai-itrade-exception.filter";
import { buildTradePdfEvidence, serializeTradePdfEvidence, serializeTradePdfEvidenceManifest } from "./serializer";
import { evidenceFixture } from "./test-fixture";

export async function generateEvidenceContractSamples() {
  const f = evidenceFixture(), bundle = buildTradePdfEvidence(f.input, f.selectors), manifest = serializeTradePdfEvidenceManifest(bundle);
  const envelope = await lastValueFrom(new TransformInterceptor().intercept({} as ExecutionContext, { handle: () => of(manifest) } as CallHandler));
  const errors: Record<string, unknown> = {};
  for (const [name, error] of Object.entries({ session: new UnauthorizedException(), denied: new ForbiddenException(),
    file: new NotFoundException({ code: "FILE_UNAVAILABLE" }), binding: new ConflictException({ code: "PDF_EVIDENCE_BINDING_INVALID" }),
    unsupported: new ConflictException({ code: "PDF_EVIDENCE_UNSUPPORTED_REPORT" }), source: new UnprocessableEntityException({ code: "PDF_EVIDENCE_UNSUPPORTED_SOURCE" }),
    audit: new ServiceUnavailableException({ code: "BUSINESS_AUDIT_UNAVAILABLE" }) })) {
    let json = ""; const headers: Record<string, string> = {};
    const response = { statusCode: 0, setHeader(k: string, v: string) { headers[k] = v; }, end(value: string) { json = value; } };
    const host = { switchToHttp: () => ({ getResponse: () => response, getRequest: () => ({ correlationId: "b18-d-synthetic" }) }) } as unknown as ArgumentsHost;
    await new ITradeExceptionFilter().catch(error, host);
    errors[name] = { status: response.statusCode, headers, body: JSON.parse(json) as unknown };
  }
  return { provenance: "REAL original B17 saved PDF producer + original recognition parser/acceptedRecognition + evidence serializer/global interceptor/filter; synthetic owner/DB/HTTP not integrated",
    selectors: f.selectors, manifest, envelope, bundle, downloadText: serializeTradePdfEvidence(bundle).toString("utf8"), errors };
}
if (require.main === module) generateEvidenceContractSamples().then(samples => {
  writeFileSync(join(__dirname, "contract-samples.json"), JSON.stringify(samples, null, 2) + "\n");
}).catch(error => { process.stderr.write(String(error) + "\n"); process.exitCode = 1; });
