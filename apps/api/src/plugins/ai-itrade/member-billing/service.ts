import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException, UnauthorizedException } from "@nestjs/common";
import { ModuleRef } from "@nestjs/core";
import { Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { AuthService } from "../../../auth/auth.service";
import type { AdminRequest } from "../../../auth/auth.types";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import { PluginRuntimeAccessService } from "../../../plugin-runtime/plugin-runtime-access.service";
import { ManagementAccessService } from "../../../rbac/management-access.service";
import { ITRADE_PERSONAL_PREFERENCES_ACCESS, type PersonalPreferencesAccess } from "../personal-preferences/access.port";
import { billingApplications, billingOffers, includedApplications, pointExchange, type BillingAccount, type BillingAdminRequest,
  type BillingOffer, type BillingRequest, type BillingState, type BillingTier } from "./catalog";
import { demoApplications, type DemoActivation } from "./demo-applications";

const billingResource = "itrade_billing_request";
export const billingPermissions = ["admin.config.manage", "admin.client.manage"] as const;
const identifier = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Order = { id: string; offer: BillingOffer; price_minor: number; credit_points: number; duration_days: number;
  status: BillingRequest["status"]; settlement: BillingRequest["settlement"]; created_at: Date; handled_at: Date | null };
type Wallet = { points: number; tier: BillingTier; tier_until: Date | null; applications: Record<string, unknown> };
type Tx = Prisma.TransactionClient;
const demoApplicationKey = (appId: string) => `demo:${appId}`;

function fields(input: unknown, keys: string[]): Record<string, unknown> {
  if (!input || typeof input !== "object" || Array.isArray(input) || Object.keys(input).some(key => !keys.includes(key))) {
    throw new BadRequestException("Invalid billing input");
  }
  return input as Record<string, unknown>;
}
function requestId(input: unknown) {
  if (typeof input !== "string" || !identifier.test(input)) throw new BadRequestException("Invalid billing request reference");
  return input;
}
function projectOrder(row: Order): BillingRequest {
  return { id: row.id, offer: row.offer, priceMinor: row.price_minor, creditPoints: row.credit_points, durationDays: row.duration_days,
    status: row.status, settlement: row.settlement, createdAt: row.created_at.toISOString(), handledAt: row.handled_at?.toISOString() ?? null };
}
function projectAccount(row: Wallet | undefined): BillingAccount {
  const now = Date.now();
  const activeTier = row?.tier_until && row.tier_until.getTime() > now;
  const applications: BillingAccount["applications"] = {};
  for (const code of billingApplications) {
    const until = row?.applications[code];
    if (typeof until === "string" && Date.parse(until) > now) applications[code] = until;
  }
  return { points: row?.points ?? 0, tier: activeTier ? row.tier : "free",
    tierUntil: activeTier ? row.tier_until!.toISOString() : null, applications };
}
function assertOrderable(account: BillingAccount, code: BillingOffer) {
  if (code === "plus" && account.tier === "pro") throw new ConflictException("Pro subscription is still active");
  if ((code === "knowledge" || code === "reports") && includedApplications[account.tier].includes(code)) {
    throw new ConflictException("The subscription already includes this application");
  }
}
async function readWallet(tx: Tx, projectId: string, memberId: string) {
  const [row] = await tx.$queryRaw<Wallet[]>`SELECT points,tier,tier_until,applications FROM public.ai_itrade_member_billing_account
    WHERE project_id=${projectId} AND member_id=${memberId}`;
  return row;
}

async function lockWallet(tx: Tx, projectId: string, memberId: string) {
  await tx.$executeRaw`INSERT INTO public.ai_itrade_member_billing_account(project_id,member_id) VALUES (${projectId},${memberId})
    ON CONFLICT (project_id,member_id) DO NOTHING`;
  const [row] = await tx.$queryRaw<Wallet[]>`SELECT points,tier,tier_until,applications FROM public.ai_itrade_member_billing_account
    WHERE project_id=${projectId} AND member_id=${memberId} FOR UPDATE`;
  return row;
}

function demoActivation(wallet: Wallet | undefined, appId: string): DemoActivation | undefined {
  // Only the simulated activation transaction writes these records.
  return wallet?.applications[demoApplicationKey(appId)] as DemoActivation | undefined;
}

@Injectable()
export class MemberBillingService {
  constructor(
    @Inject(ITRADE_PERSONAL_PREFERENCES_ACCESS) private readonly personal: PersonalPreferencesAccess,
    private readonly modules: ModuleRef, private readonly plugins: PluginRuntimeAccessService,
  ) {}

  read(request: ClientRequest, query: unknown): Promise<BillingState> {
    fields(query, []);
    return this.personal.run(request, "read", async ({ tx, projectId, memberId }) => ({
      account: projectAccount(await readWallet(tx, projectId, memberId)),
      requests: (await tx.$queryRaw<Order[]>`SELECT id,offer,price_minor,credit_points,duration_days,status,settlement,created_at,handled_at
        FROM public.ai_itrade_member_billing_request WHERE project_id=${projectId} AND member_id=${memberId}
        ORDER BY created_at DESC,id LIMIT 20`).map(projectOrder),
    }));
  }

  readDemoApplications(request: ClientRequest, query: unknown): Promise<DemoActivation[]> {
    fields(query, []);
    return this.personal.run(request, "read", async ({ tx, projectId, memberId }) => {
      const wallet = await readWallet(tx, projectId, memberId);
      return demoApplications.flatMap(app => demoActivation(wallet, app.id) ?? []);
    });
  }

  simulateActivation(request: ClientRequest, input: unknown): Promise<DemoActivation> {
    const { appId, variantId } = fields(input, ["appId", "variantId"]);
    const app = demoApplications.find(item => item.id === appId);
    const variant = app?.variants.find(item => item.id === variantId);
    if (!app || !variant) throw new BadRequestException("Unknown demo application or variant");

    return this.personal.run(request, "save", async ({ tx, projectId, memberId, correlationId }) => {
      const wallet = await lockWallet(tx, projectId, memberId);
      const existing = demoActivation(wallet, app.id);
      if (existing) return existing;
      const activation: DemoActivation = { appId: app.id, variantId: variant.id, priceMinor: variant.priceMinor, activatedAt: new Date().toISOString() };
      await tx.$executeRaw`UPDATE public.ai_itrade_member_billing_account
        SET applications=jsonb_set(applications, ARRAY[${demoApplicationKey(app.id)}]::text[], ${JSON.stringify(activation)}::jsonb)
        WHERE project_id=${projectId} AND member_id=${memberId}`;
      await tx.auditLog.create({ data: { module: "ai-itrade", action: "member_demo_application_activated", userId: memberId,
        resourceType: "itrade_demo_application", resourceId: app.id, requestSummary: { correlationId, ...activation } } });
      return activation;
    });
  }

  create(request: ClientRequest, input: unknown) {
    const { offer } = fields(input, ["offer"]);
    if (typeof offer !== "string" || !Object.hasOwn(billingOffers, offer)) throw new BadRequestException("Unknown billing offer");
    const code = offer as BillingOffer, selected = billingOffers[code];
    return this.personal.run(request, "save", async ({ tx, projectId, memberId, correlationId }) => {
      assertOrderable(projectAccount(await readWallet(tx, projectId, memberId)), code);
      const id = randomUUID();
      const [row] = await tx.$queryRaw<Order[]>`INSERT INTO public.ai_itrade_member_billing_request
        (id,project_id,member_id,offer,price_minor,credit_points,duration_days)
        VALUES (${id}::uuid,${projectId},${memberId},${code},${selected.priceMinor},${"points" in selected ? selected.points : 0},${"days" in selected ? selected.days : 0})
        ON CONFLICT (project_id,member_id,offer) WHERE status='pending' DO UPDATE SET offer=EXCLUDED.offer
        RETURNING id,offer,price_minor,credit_points,duration_days,status,settlement,created_at,handled_at`;
      if (row.id === id) await tx.auditLog.create({ data: { module: "ai-itrade", action: "member_billing_requested", userId: memberId,
        resourceType: billingResource, resourceId: id, requestSummary: { correlationId, offer: code, priceMinor: row.price_minor } } });
      return projectOrder(row);
    });
  }

  private supportAccess<T>(request: AdminRequest, operation: (tx: Tx, projectId: string, actor: string) => Promise<T>) {
    const session = request.adminSession;
    if (!session || session.sub !== request.user?.id) throw new UnauthorizedException();
    const auth = this.modules.get(AuthService, { strict: false });
    return this.modules.get(ManagementAccessService, { strict: false }).write(session.sub, [...billingPermissions], async tx => {
      await auth.assertSessionInTransaction(tx, session);
      const projectId = await this.plugins.projectId(tx);
      await this.plugins.assertEnabledInTransaction(tx, projectId, "ai-itrade");
      const value = await operation(tx, projectId, session.sub);
      await this.plugins.assertEnabledInTransaction(tx, projectId, "ai-itrade");
      await auth.assertSessionInTransaction(tx, session);
      return value;
    });
  }

  list(request: AdminRequest, input: unknown): Promise<BillingAdminRequest[]> {
    const { id } = fields(input, ["id"]);
    const filter = id === undefined ? Prisma.sql`r.status='pending'` : Prisma.sql`r.id=${requestId(id)}::uuid`;
    return this.supportAccess(request, async (tx, projectId) => {
      const rows = await tx.$queryRaw<(Order & { member_name: string })[]>`SELECT r.id,r.offer,r.price_minor,r.credit_points,r.duration_days,
        r.status,r.settlement,r.created_at,r.handled_at,m.nickname AS member_name
        FROM public.ai_itrade_member_billing_request r JOIN public.member_user m ON m.id=r.member_id
        WHERE r.project_id=${projectId} AND (${filter}) ORDER BY r.created_at DESC,r.id LIMIT 30`;
      return rows.map(row => ({ ...projectOrder(row), memberName: row.member_name }));
    });
  }

  complete(request: AdminRequest, id: unknown, input: unknown): Promise<BillingRequest> {
    const reference = requestId(id), { settlement } = fields(input, ["settlement"]);
    if (settlement !== "offline" && settlement !== "points") throw new BadRequestException("Select a settlement method");
    return this.supportAccess(request, async (tx, projectId, operator) => {
      const [row] = await tx.$queryRaw<(Order & { member_id: string })[]>`SELECT r.id,r.member_id,r.offer,r.price_minor,r.credit_points,r.duration_days,
        r.status,r.settlement,r.created_at,r.handled_at FROM public.ai_itrade_member_billing_request r JOIN public.member_user m ON m.id=r.member_id
        WHERE r.id=${reference}::uuid AND r.project_id=${projectId} AND m.status='active' AND m.deleted_at IS NULL FOR UPDATE OF r`;
      if (!row) throw new NotFoundException("Billing request unavailable");
      if (row.status === "completed") {
        if (row.settlement !== settlement) throw new ConflictException("Billing request was already settled");
        return projectOrder(row);
      }
      const selected = billingOffers[row.offer];
      if (!selected || (settlement === "points" && selected.kind !== "application")) throw new BadRequestException("Settlement unavailable");
      const memberId = row.member_id;
      const wallet = await lockWallet(tx, projectId, memberId);
      const account = projectAccount(wallet);
      assertOrderable(account, row.offer);
      const pointsDelta = selected.kind === "recharge" ? row.credit_points : settlement === "points" ? -(row.price_minor / pointExchange.cnyMinorPerPoint) : 0;
      const points = account.points + pointsDelta;
      if (!Number.isInteger(points) || points < 0 || points > 1_000_000_000) throw new ConflictException("Insufficient or invalid points balance");
      let { tier, tierUntil } = account;
      const applications = { ...account.applications };
      const extend = (until?: string | null) => new Date(Math.max(until ? Date.parse(until) : 0, Date.now()) + row.duration_days * 86400_000).toISOString();
      if (row.offer === "plus" || row.offer === "pro") {
        tierUntil = extend(tier === row.offer ? tierUntil : null);
        tier = row.offer;
      } else if (row.offer === "website" || row.offer === "knowledge" || row.offer === "reports") {
        applications[row.offer] = extend(applications[row.offer]);
      }
      await tx.$executeRaw`UPDATE public.ai_itrade_member_billing_account SET points=${points},tier=${tier},
        tier_until=${tierUntil}::timestamptz,applications=applications || ${JSON.stringify(applications)}::jsonb
        WHERE project_id=${projectId} AND member_id=${memberId}`;
      const [completed] = await tx.$queryRaw<Order[]>`UPDATE public.ai_itrade_member_billing_request SET status='completed',
        settlement=${settlement},handled_at=clock_timestamp(),handled_by=${operator} WHERE id=${reference}::uuid AND project_id=${projectId}
        RETURNING id,offer,price_minor,credit_points,duration_days,status,settlement,created_at,handled_at`;
      await tx.auditLog.create({ data: { module: "ai-itrade", action: "member_billing_completed", userId: operator,
        resourceType: billingResource, resourceId: reference, requestSummary: { correlationId: request.correlationId ?? null, settlement, offer: row.offer },
        beforeData: { points: account.points, tier: account.tier }, afterData: { points, pointsDelta, tier, tierUntil, applications } } });
      return projectOrder(completed);
    });
  }
}
