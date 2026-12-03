import { BadRequestException } from "@nestjs/common";
export const NEWS_SETTINGS_KEY = "itrade.news.settings";
export const NEWS_SECRET_KEY = "itrade.news.apiKey";
export type NewsSettings = { enabled: boolean; intervalMinutes: number; provider: "wto" | "bocha"; searchQuery: string };
export const defaultNewsSettings = (): NewsSettings => ({ enabled: true, intervalMinutes: 60, provider: "wto", searchQuery: "国际贸易 海外市场 贸易政策" });
export function newsSettings(value: unknown): NewsSettings {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new BadRequestException("Invalid news settings");
  const v = value as Record<string, unknown>;
  if (Object.keys(v).sort().join() !== "enabled,intervalMinutes,provider,searchQuery" || typeof v.enabled !== "boolean" ||
      !Number.isInteger(v.intervalMinutes) || Number(v.intervalMinutes) < 15 || Number(v.intervalMinutes) > 1440 ||
      !["wto", "bocha"].includes(String(v.provider)) || typeof v.searchQuery !== "string" || !v.searchQuery.trim() ||
      v.searchQuery.length > 200 || [...v.searchQuery].some(c => c.charCodeAt(0) < 32)) throw new BadRequestException("Invalid news settings");
  return { enabled: v.enabled, intervalMinutes: Number(v.intervalMinutes), provider: v.provider as NewsSettings["provider"], searchQuery: v.searchQuery.trim() };
}
