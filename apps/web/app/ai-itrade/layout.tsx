import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "AI-iTrade Brain · 国际数字贸易智能平台",
  description: "企业营销、贸易文档、资料问答与业务协作工作台",
};

export default function ITradeLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}
