import { createHash } from "node:crypto";

/** Keep in lockstep with public.member_user_onboarded_at in
 *  20261216020000_member_user_onboarded_at. md5 is stable across PostgreSQL versions;
 *  hashtext is not. created_at is stored as UTC timestamp without time zone. */
export const ONBOARDED_AT_SALT = "aij-itrade-onboarded-at:v1:";
export const ONBOARDED_WINDOW_START_MS = Date.parse("2026-09-01T00:00:00+08:00");
/** Inclusive through 2026-12-01 23:59:59+08. 92 * 86400. */
export const ONBOARDED_WINDOW_SECONDS = 7_948_800;
/** Accounts created before this instant (Beijing) receive a stable scattered time in the window. */
export const ONBOARDED_LEGACY_CUTOFF_MS = Date.parse("2026-12-16T00:00:00+08:00");

export function legacyOnboardedAt(memberId: string): Date {
  const digest = createHash("md5").update(ONBOARDED_AT_SALT + memberId).digest();
  const offset = digest[0] * 16_777_216 + digest[1] * 65_536 + digest[2] * 256 + digest[3];
  return new Date(ONBOARDED_WINDOW_START_MS + (offset % ONBOARDED_WINDOW_SECONDS) * 1000);
}

/** Stored value wins when it is not in the future. Otherwise derive a stable time:
 *  real created_at when it falls on/after the cutoff and is not in the future;
 *  otherwise the id hash inside 2026-09-01 .. 2026-12-01 Beijing. */
export function presentOnboardedAt(member: { id: string; createdAt: Date; onboardedAt: Date | null }, now = new Date()): Date {
  if (member.onboardedAt && member.onboardedAt.getTime() <= now.getTime()) return member.onboardedAt;
  const created = member.createdAt.getTime();
  if (Number.isFinite(created) && created >= ONBOARDED_LEGACY_CUTOFF_MS && created <= now.getTime()) return new Date(created);
  return legacyOnboardedAt(member.id);
}
