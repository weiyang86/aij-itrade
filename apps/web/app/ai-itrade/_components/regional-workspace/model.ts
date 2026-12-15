import type { ShellIconName } from "../shell/Icon";

export const markets = {
  CN: { region: "中国", city: "北京", zone: "Asia/Shanghai" },
  SG: { region: "新加坡", city: "新加坡", zone: "Asia/Singapore" },
  MY: { region: "马来西亚", city: "吉隆坡", zone: "Asia/Kuala_Lumpur" },
  TH: { region: "泰国", city: "曼谷", zone: "Asia/Bangkok" },
  VN: { region: "越南", city: "河内", zone: "Asia/Ho_Chi_Minh" },
  ID: { region: "印度尼西亚", city: "雅加达", zone: "Asia/Jakarta" },
  PH: { region: "菲律宾", city: "马尼拉", zone: "Asia/Manila" },
} as const;

export type Market = keyof typeof markets;
export const marketCodes = Object.keys(markets) as Market[];
type Holiday = { date: string; end: string; title: string; url: string; regional: boolean };
export type CalendarSnapshot = {
  month: string | null;
  markets: { market: Market; fetchedAt: string; holidays: Holiday[] }[];
  unavailable: Market[];
};
export type CalendarEvent = Holiday & { market?: Market; kind: "holiday" | "campaign" };

export const dateFor = (now: Date, timeZone = markets.CN.zone as string) =>
  new Intl.DateTimeFormat("sv-SE", { timeZone, dateStyle: "short" }).format(now);

export function moveDate(date: string, days: number) {
  return new Date(Date.parse(date) + days * 86_400_000).toISOString().slice(0, 10);
}

export function moveMonth(month: string, amount: number) {
  const date = new Date(month + "-01T00:00:00Z");
  date.setUTCMonth(date.getUTCMonth() + amount);
  return date.toISOString().slice(0, 7);
}

export function monthGrid(month: string) {
  const first = month + "-01";
  const offset = (new Date(first).getUTCDay() + 6) % 7;
  const days = Math.round((Date.parse(moveMonth(month, 1) + "-01") - Date.parse(first)) / 86_400_000);
  return Array.from({ length: Math.ceil((days + offset) / 7) * 7 }, (_, index) => moveDate(first, index - offset));
}

const southeastAsiaSales = "https://www.jtexpress.sg/insights/the-biggest-sale-events-across-southeast-asia";
const campaignDates = [
  ["06-18", "618 年中备货", "CN", "https://www.jd.com/"],
  ["09-09", "9.9 电商促销备战", "SEA", southeastAsiaSales],
  ["10-10", "10.10 电商促销备战", "SEA", southeastAsiaSales],
  ["11-11", "11.11 电商促销备战", "ALL", southeastAsiaSales],
  ["12-12", "12.12 电商促销备战", "SEA", southeastAsiaSales],
  ["12-25", "圣诞季履约提醒", "ALL", "https://www.officeholidays.com/holidays/christmas-day"],
] as const;

export function calendarEvents(years: readonly string[], snapshot?: CalendarSnapshot) {
  const holidays: CalendarEvent[] = (snapshot?.markets ?? []).flatMap(source =>
    source.holidays.map(holiday => ({ ...holiday, kind: "holiday", market: source.market })));
  const campaigns: CalendarEvent[] = [...new Set(years)].flatMap(year => campaignDates.flatMap(([day, title, scope, url]) => {
    const date = year + "-" + day;
    const range = scope === "CN" ? ["CN" as const] : scope === "SEA" ? marketCodes.filter(code => code !== "CN") : marketCodes;
    return range.map(market => ({ date, end: moveDate(date, 1), title, url, market, kind: "campaign", regional: false }));
  }));
  return [...holidays, ...campaigns];
}

export function relevantEvents(events: CalendarEvent[], market: Market | "all") {
  if (market !== "all") return events.filter(event => event.market === market);
  const unique = new Map<string, CalendarEvent>();
  for (const event of events) {
    if (event.kind === "holiday") unique.set(event.market + event.date + event.title, event);
    else {
      const key = event.date + event.title;
      unique.set(key, unique.has(key) ? { ...event, market: undefined } : event);
    }
  }
  return [...unique.values()];
}

export type AppLink = { name: string; description: string; url: string; icon: ShellIconName; tone: string };
export const companyApps: AppLink[] = [
  { name: "数字永生", description: "数字人服务", url: "https://human.cqfangzhen.cn/", icon: "analysis", tone: "violet" },
  { name: "数字人 2.0", description: "数字人工作台", url: "https://person.cqfangzhen.cn/", icon: "chat", tone: "blue" },
  { name: "管理总后台", description: "方振管理平台", url: "https://middle.cqfangzhen.cn/", icon: "settings", tone: "teal" },
  { name: "营销矩阵", description: "渠道与内容营销", url: "https://seo.cqfangzhen.cn/", icon: "marketing", tone: "blue" },
  { name: "数字人 1.0", description: "数字人应用", url: "https://shuziren.cqfangzhen.cn/", icon: "globe", tone: "violet" },
  { name: "智能客服", description: "网站与客户咨询", url: "https://www.cqfangzhen.cn/", icon: "chat", tone: "teal" },
];

export const officeTools: { label: string; items: AppLink[] }[] = [
  { label: "电商平台", items: [
    { name: "Shopee Seller Centre", description: "新加坡卖家中心", url: "https://seller.shopee.sg/", icon: "marketing", tone: "amber" },
    { name: "Lazada Seller Center", description: "新加坡卖家中心", url: "https://sellercenter.lazada.sg/", icon: "marketing", tone: "violet" },
    { name: "TikTok Shop", description: "跨境卖家中心", url: "https://seller.tiktokglobalshop.com/", icon: "analysis", tone: "teal" },
  ] },
  { label: "AI 与设计", items: [
    { name: "ChatGPT", description: "选品调研与文案", url: "https://chatgpt.com/", icon: "chat", tone: "teal" },
    { name: "DeepSeek", description: "多语内容与问答", url: "https://chat.deepseek.com/", icon: "knowledge", tone: "blue" },
    { name: "Canva", description: "图片编辑与海报设计", url: "https://www.canva.com/", icon: "analysis", tone: "violet" },
    { name: "CapCut", description: "短视频剪辑", url: "https://www.capcut.com/", icon: "trade", tone: "blue" },
  ] },
  { label: "社交与客服", items: [
    { name: "Meta Business Suite", description: "Facebook 与 Instagram", url: "https://business.facebook.com/", icon: "globe", tone: "blue" },
    { name: "WhatsApp Business", description: "客户沟通与商品目录", url: "https://business.whatsapp.com/", icon: "chat", tone: "teal" },
    { name: "LINE Official Account", description: "泰国市场社群运营", url: "https://www.linebiz.com/th/service/line-official-account/", icon: "chat", tone: "teal" },
    { name: "Zalo Official Account", description: "越南市场社群运营", url: "https://oa.zalo.me/", icon: "chat", tone: "blue" },
  ] },
];
