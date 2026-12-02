import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = { title: "AI-iTrade · 国际数字贸易", description: "AI-iTrade 企业业务与管理中心" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="zh-CN"><body>{children}</body></html>;
}
