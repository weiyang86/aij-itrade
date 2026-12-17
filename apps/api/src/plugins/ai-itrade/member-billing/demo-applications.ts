export const applicationCategories = ["EMAI营销大师", "EMAI企微平台", "E-Mind智能体协同中台", "Ego记忆空间"] as const;

type ApplicationVariant = {
  id: string;
  name: string;
  priceMinor: number | null;
  startingAt?: true;
};

export type DemoApplication = {
  id: string;
  name: string;
  category: (typeof applicationCategories)[number];
  description: string;
  notes?: string;
  variants: readonly ApplicationVariant[];
};

export const demoApplications: readonly DemoApplication[] = [
  { id: "lead-assistant", name: "AI获客助手", category: "EMAI营销大师", description: "辅助整理抖音、快手、小红书等渠道的获客线索。", notes: "年度付费。",
    variants: [{ id: "annual", name: "年度版", priceMinor: 98_000 }] },
  { id: "ai-live", name: "AI直播", category: "EMAI营销大师", description: "面向直播营销，提供软件或含手机硬件的方案。",
    variants: [{ id: "software", name: "软件版", priceMinor: 398_000 }, { id: "phone-kit", name: "软件＋硬件（手机）", priceMinor: 598_000 }] },
  { id: "seo-matrix", name: "SEO营销矩阵平台", category: "EMAI营销大师", description: "面向电脑端的搜索营销与内容矩阵管理。", notes: "次年运维费用按市场定价的 10% 计。",
    variants: [{ id: "pc", name: "PC平台", priceMinor: 1_980_000 }] },
  { id: "smart-search", name: "EMAI智能搜索", category: "EMAI营销大师", description: "以问答词为单位配置品牌、产品或业务搜索内容。", notes: "按问答词数量购买。",
    variants: [{ id: "keywords", name: "问答词", priceMinor: 1_180_000 }] },
  { id: "digital-human", name: "数字人", category: "EMAI营销大师", description: "通过小程序入口使用数字人服务。", notes: "包含 5,000 算力，后续按需购买算力。",
    variants: [{ id: "mini-program", name: "小程序", priceMinor: 98_000 }] },
  { id: "sales-agent", name: "E脑智能体＋AI销售客服", category: "EMAI企微平台", description: "为销售咨询与客户跟进提供智能客服，可选择企业微信、小程序或本地部署。", notes: "企业微信 SaaS 版新增数字客服账号 ¥800／个。",
    variants: [{ id: "wecom", name: "SaaS版（对接企微）", priceMinor: 980_000 }, { id: "mini-program", name: "SaaS版（对接小程序）", priceMinor: 1_280_000 }, { id: "local", name: "本地部署版", priceMinor: 2_980_000 }] },
  { id: "private-agent", name: "EMAI私域智能体", category: "E-Mind智能体协同中台", description: "为企业私域运营提供智能体，可搭配企业微信、小程序或本地环境使用。",
    variants: [{ id: "wecom", name: "SaaS＋企微", priceMinor: 980_000 }, { id: "mini-program", name: "SaaS＋小程序", priceMinor: 1_280_000 }, { id: "local", name: "SaaS＋本地部署", priceMinor: 2_980_000 }] },
  { id: "knowledge-setup", name: "知识库搭建", category: "E-Mind智能体协同中台", description: "整理公司、品牌与产品资料，搭建知识库并进行资料训练。",
    variants: [{ id: "setup", name: "知识库搭建与训练", priceMinor: 1_280_000 }] },
  { id: "e-mind-platform", name: "E-Mind协调中台", category: "E-Mind智能体协同中台", description: "根据企业流程定制 E脑智能体及协同方案。",
    variants: [{ id: "custom", name: "E脑智能体定制", priceMinor: null }] },
  { id: "ego-memory", name: "数字永生产品", category: "Ego记忆空间", description: "面向数字记忆管理的云端及本地部署产品。",
    variants: [{ id: "cloud", name: "云端部署", priceMinor: 2_980_000 }, { id: "local", name: "本地化部署", priceMinor: 6_980_000, startingAt: true }] },
];

export type DemoActivation = { appId: string; variantId: string; activatedAt: string; priceMinor: number | null };
