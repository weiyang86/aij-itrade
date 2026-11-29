"use client";
import { useEffect, useMemo, useState } from "react";
import { clientApi } from "../../../../components/client-api.mjs";
import { PublicCampaignTemplate, type PublicCampaignData } from "../../../_components/campaign-publication";
import { PublicLeadForm, createPublicLeadApi } from "../../../_components/leads";
import styles from "./public.module.css";

export function PublicCampaignHost({ slug }: { slug: string }) {
  const [data, setData] = useState<PublicCampaignData | null>(null), [error, setError] = useState("");
  const api = useMemo(() => createPublicLeadApi(clientApi), []);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true; const abort = new AbortController();
    clientApi<PublicCampaignData>(`/public/plugins/ai-itrade/campaigns/${encodeURIComponent(slug)}`, { signal: abort.signal })
      .then(value => { if (active) setData(value); }).catch(() => { if (active) setError("活动不可访问、已撤回或授权已失效。"); });
    return () => { active = false; abort.abort(); };
  }, [slug, attempt]);
  return <main className={styles.page}>
    {data ? <PublicCampaignTemplate data={data}><PublicLeadForm slug={slug} api={api} /></PublicCampaignTemplate>
      : error ? <section role="alert"><h1>活动当前不可访问</h1><p>{error}</p><button type="button" onClick={() => { setError(""); setAttempt(v => v + 1); }}>重新检查</button></section>
        : <p role="status">正在检查活动有效版本…</p>}
  </main>;
}
