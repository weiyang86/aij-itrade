export const dynamic = "force-dynamic";
import Link from "next/link";

type HealthResponse = {
  success: boolean;
  data: { service: string; status: string; scope: string; time: string; database: string; enabledPlugins: string[] };
};

async function getHealth(): Promise<HealthResponse["data"] | null> {
  try {
    const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/health`, { cache: "no-store", signal: AbortSignal.timeout(3000) });
    if (!response.ok) return null;
    const body = await response.json() as HealthResponse;
    if (!body.success || body.data.service !== process.env.AIJ_API_SERVICE || body.data.scope !== "process") return null;
    return body.data;
  } catch { return null; }
}

export default async function Home() {
  const health = await getHealth();
  return (
    <main>
      <p className="eyebrow">国际数字贸易</p>
      <h1>AI-iTrade</h1>
      <p>连接企业知识、营销与贸易业务。选择客户门户或管理员入口继续。</p>
      <section aria-labelledby="process-status">
        <h2 id="process-status">API 进程状态</h2>
        <p role="status">{health?.status === "ok" ? "服务已连接" : "服务暂不可用，请稍后重试"}</p>
        <dl>
          <dt>API 地址</dt><dd><a href={`${process.env.NEXT_PUBLIC_API_URL}/health`}>{process.env.NEXT_PUBLIC_API_URL}/health</a></dd>
          <dt>服务标识</dt><dd>{health?.service ?? "尚未获取"}</dd>
          <dt>检查时间</dt><dd>{health?.time ?? "尚未获取"}</dd>
          <dt>插件</dt><dd>{health ? (health.enabledPlugins.length ? health.enabledPlugins.join(", ") : "未装配插件") : "尚未获取"}</dd>
        </dl>
      </section>
      <p><Link href="/login">进入管理员登录</Link></p>
      <p><Link href="/ai-itrade">进入客户门户</Link></p>
      <p className="note">进程健康结果不代表数据库就绪。管理员登录需要本项目认证与数据库配置。</p>
    </main>
  );
}
