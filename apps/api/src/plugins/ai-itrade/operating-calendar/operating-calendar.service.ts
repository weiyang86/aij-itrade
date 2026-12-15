import { BadRequestException, Inject, Injectable, type OnModuleInit } from "@nestjs/common";
import { ModuleRef } from "@nestjs/core";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import { PrismaService } from "../../../prisma/prisma.service";
import { RuntimeRegistry } from "../../../async-runtime/registry";
import { PluginRuntimeAccessService } from "../../../plugin-runtime/plugin-runtime-access.service";
import type { BusinessAccessPort } from "../business-access/types";
import { ITRADE_BUSINESS_ACCESS } from "../marketing-tasks/business-access.port";
import { overviewQuery } from "../business-overview/input";
import { calendarMonth, fetchMarketHolidays, marketFeeds, type CalendarMarket, type CalendarSnapshot } from "./holiday-feed";

const jobType = "ai-itrade.operating-calendar-refresh";
const scopeId = "ai-itrade-operating-calendar";
const markets = Object.keys(marketFeeds) as CalendarMarket[];
const jobFilter = { jobType, jobVersion: 1, scope: "global", scopeId, status: "completed", deletedAt: null } as const;

function savedSnapshot(value: unknown): CalendarSnapshot | null {
  if (!value || typeof value !== "object" || !("month" in value) || !("markets" in value) || !("unavailable" in value)
    || typeof value.month !== "string" || !Array.isArray(value.markets) || !Array.isArray(value.unavailable)) return null;
  return value as CalendarSnapshot;
}

@Injectable()
export class OperatingCalendarService implements OnModuleInit {
  constructor(
    private readonly modules: ModuleRef,
    private readonly prisma: PrismaService,
    private readonly plugins: PluginRuntimeAccessService,
    @Inject(ITRADE_BUSINESS_ACCESS) private readonly access: BusinessAccessPort,
  ) {}

  onModuleInit() {
    const registry = this.modules.get(RuntimeRegistry, { strict: false });
    registry.registerOrchestratedJob(jobType, 1, async job => {
      const expectedMonth = calendarMonth(new Date());
      if (job.idempotencyKey !== scopeId + ":" + expectedMonth) {
        throw Object.assign(new Error("OPERATING_CALENDAR_MONTH_EXPIRED"), { runtimeRetryable: false });
      }
      await this.prisma.$transaction(async tx => {
        await this.plugins.assertEnabledInTransaction(tx, await this.plugins.projectId(tx), "ai-itrade");
      });
      const previous = await this.prisma.runtimeJob.findFirst({ where: jobFilter, orderBy: { completedAt: "desc" }, select: { resultReference: true } });
      const saved = savedSnapshot(previous?.resultReference);
      const signal = AbortSignal.any([job.signal, AbortSignal.timeout(16_000)]);
      const sources = await Promise.allSettled(markets.map(market => fetchMarketHolidays(market, expectedMonth, signal)));
      if (job.signal.aborted || sources.every(source => source.status === "rejected")) throw new Error("OPERATING_CALENDAR_SOURCES_UNAVAILABLE");
      const result: CalendarSnapshot = { month: expectedMonth, markets: [], unavailable: [] };
      sources.forEach((source, index) => {
        const market = markets[index];
        if (source.status === "fulfilled") { result.markets.push(source.value); return; }
        result.unavailable.push(market);
        const lastMarket = saved?.markets.find(value => value.market === market);
        if (lastMarket) result.markets.push(lastMarket);
      });
      return { resultReference: result };
    });
    registry.registerSchedule({
      code: jobType, calendarMonthTimeZone: "Asia/Shanghai",
      job: now => ({
        type: jobType, version: 1, scope: { type: "global", id: scopeId }, payload: { month: calendarMonth(now) },
        idempotencyKey: scopeId + ":" + calendarMonth(now), maxAttempts: 3, timeoutMs: 25_000,
      }),
    });
  }

  read(request: ClientRequest, input: unknown) {
    if (!input || typeof input !== "object" || Object.keys(input).join() !== "enterpriseId") throw new BadRequestException("Invalid calendar query");
    const { enterpriseId } = overviewQuery({ ...input, days: "30" }, new Date());
    return this.access.run(request, "view", { enterpriseId, kind: "trade-document", event: "trade-document.overview-read" }, async context => {
      const last = await context.tx.runtimeJob.findFirst({
        where: jobFilter, orderBy: { completedAt: "desc" }, select: { resultReference: true },
      });
      return savedSnapshot(last?.resultReference) ?? { month: null, markets: [], unavailable: markets };
    });
  }
}
