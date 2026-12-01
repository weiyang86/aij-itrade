import "reflect-metadata";
import { BadRequestException, ForbiddenException, ServiceUnavailableException, UnauthorizedException } from "@nestjs/common";
import type { ArgumentsHost, CallHandler, ExecutionContext, HttpException } from "@nestjs/common";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { lastValueFrom, of } from "rxjs";
import { TransformInterceptor } from "../../../common/interceptors/transform.interceptor";
import { ITradeExceptionFilter } from "../ai-itrade-exception.filter";
import { parseBusinessSearchQuery } from "./input";
import { serializeBusinessSearchPage } from "./serializer";
import type { BusinessSearchRow } from "./types";

async function errorWire(error: HttpException) {
  let body = ""; const headers: Record<string, string> = {};
  const response = { statusCode: 0, setHeader(k: string, v: string) { headers[k] = v; }, end(v: string) { body = v; } };
  const host = { switchToHttp: () => ({ getResponse: () => response, getRequest: () => ({ correlationId: "b18-search-contract" }) }) } as unknown as ArgumentsHost;
  await new ITradeExceptionFilter().catch(error, host);
  return { status: response.statusCode, headers, body: JSON.parse(body) as unknown };
}
const envelope = (data: unknown) => lastValueFrom(new TransformInterceptor().intercept({} as ExecutionContext, { handle: () => of(data) } as CallHandler));
/** Synthetic storage rows, REAL input/serializer/global interceptor/error filter. No DB/HTTP claim. */
export async function generateBusinessSearchContractSamples() {
  const input = { enterpriseId: "enterprise-A", kind: "marketing-task", q: "  １００%_\\'报价  ", page: "1", pageSize: "2" };
  const query = parseBusinessSearchQuery(input);
  const rows: BusinessSearchRow[] = [
    { id: "task-B", enterpriseId: query.enterpriseId, kind: "marketing-task", title: "100%_\\'报价 <script>示例</script>", revision: 3, updatedAt: new Date("2026-12-01T01:00:00.000Z"), synthetic: true },
    { id: "task-A", enterpriseId: query.enterpriseId, kind: "marketing-task", title: "100%_\\'报价 第二条", revision: 1, updatedAt: new Date("2026-12-01T00:00:00.000Z"), synthetic: true },
  ];
  const list = serializeBusinessSearchPage({ items: rows, total: 3 }, query, true);
  const defaultList = serializeBusinessSearchPage({ items: rows, total: 2 }, { ...query, pageSize: 20 }, true);
  const lastPage = serializeBusinessSearchPage({ items: [{ ...rows[1], id: "task-0", updatedAt: "2026-11-30T00:00:00.000Z" }], total: 3 }, { ...query, page: 2 }, true);
  const empty = serializeBusinessSearchPage({ items: [], total: 0 }, { ...query, pageSize: 20 }, true);
  const outOfRange = serializeBusinessSearchPage({ items: [], total: 3 }, { ...query, page: 10000 }, true);
  const trade = serializeBusinessSearchPage({ items: [{ ...rows[0], id: "trade-A", kind: "trade-document" }], total: 1 }, { ...query, kind: "trade-document", pageSize: 20 }, true);
  return {
    provenance: "Synthetic storage rows + production input/serializer/global interceptor/exception filter; DB/HTTP/authorization not exercised",
    request: input, normalized: query, list, defaultList, empty, lastPage, outOfRange, trade, item: list.items[0],
    envelopes: { list: await envelope(list), defaultList: await envelope(defaultList), empty: await envelope(empty), lastPage: await envelope(lastPage), outOfRange: await envelope(outOfRange), trade: await envelope(trade) },
    errors: { invalid: await errorWire(new BadRequestException()), session: await errorWire(new UnauthorizedException()),
      denied: await errorWire(new ForbiddenException()), unavailable: await errorWire(new ServiceUnavailableException()) },
  };
}
if (require.main === module) generateBusinessSearchContractSamples().then(samples => {
  writeFileSync(join(__dirname, "contract-samples.json"), JSON.stringify(samples, null, 2) + "\n");
}).catch(() => { process.exitCode = 1; });
