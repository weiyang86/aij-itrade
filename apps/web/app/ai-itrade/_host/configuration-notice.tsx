"use client";

import type { ITradeHostHealth } from "@aij/contracts";
import { Alert } from "antd";
import { useEffect, useState } from "react";

export function ITradeConfigurationNotice() {
  const [message, setMessage] = useState("正在确认 AI-iTrade 宿主配置…");
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        if (!process.env.NEXT_PUBLIC_API_URL) throw new Error();
        const response = await fetch(process.env.NEXT_PUBLIC_API_URL + "/plugins/ai-itrade/health", { cache: "no-store", credentials: "omit", signal: controller.signal });
        if (!response.ok) throw new Error();
        const body = await response.json() as { success: boolean; data: ITradeHostHealth };
        if (!body.success) throw new Error();
        setMessage(body.data.configured ? "宿主配置已声明；登录、授权范围和插件启用状态仍由服务端逐次检查。" : "宿主尚未配置：" + body.data.missing.join("、") + "。登录和业务数据暂不可用。");
      } catch { if (!controller.signal.aborted) setMessage("AI-iTrade 宿主尚未装载或暂不可用，请联系管理员检查插件与服务配置。"); }
    }
    void load(); return () => controller.abort();
  }, []);
  return <Alert showIcon type="info" title={message} />;
}
