"use client";
import { useEffect, useRef, useState } from "react";
import { Alert, Button, Checkbox, Input, InputNumber, Select } from "antd";
import Link from "next/link";
import type { AdminSettingsRequest } from "./plugin-settings/types";
type Settings = { enabled: boolean; intervalMinutes: number; provider: 'wto'|'bocha'; searchQuery: string };
type Snapshot = { settings: Settings; version: number; updatedAt: string | null; status?: { provider: string; status: string; last_success_at: string | null; error_code: string | null; runtime_job_id: string | null } | null };
export function NewsSettings({ request }: { request: AdminSettingsRequest }) {
  const [snapshot,setSnapshot]=useState<Snapshot|null>(null),[draft,setDraft]=useState<Settings|null>(null),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState('');
  const epoch=useRef(0), base='/admin/plugins/ai-itrade/news-settings';
  async function load() { const e=++epoch.current;setBusy(true);setError('');try{const v=await request<Snapshot>(base);if(e===epoch.current){setSnapshot(v);setDraft(v.settings);}}catch{if(e===epoch.current)setError('资讯配置读取失败，请确认当前管理权限。');}finally{if(e===epoch.current)setBusy(false);} }
  useEffect(()=>{let disposed=false;void Promise.resolve().then(()=>{if(!disposed)void load();});return()=>{disposed=true;epoch.current++;};},[]); // eslint-disable-line react-hooks/exhaustive-deps
  async function save(){if(!draft||!snapshot||busy)return;const e=++epoch.current;setBusy(true);setError('');setMessage('');try{const v=await request<Snapshot>(base,'PUT',{settings:draft,expectedVersion:snapshot.version});if(e===epoch.current){setSnapshot(v);setDraft(v.settings);setMessage('配置已保存，下次调度按新间隔和来源执行。');}}catch{if(e===epoch.current)setError('配置未保存。若其他管理员已更新，请重新加载并合并；当前输入已保留。');}finally{if(e===epoch.current)setBusy(false);} }
  async function collect(){if(busy)return;const e=++epoch.current;setBusy(true);setMessage('');setError('');try{const v=await request<{jobId:string}>(base+'/refresh','POST',{});if(e===epoch.current)setMessage('采集任务已排队：'+v.jobId+'。请稍后重新加载状态，排队不代表采集成功。');}catch{if(e===epoch.current)setError('采集请求未提交，请核对配置与权限。');}finally{if(e===epoch.current)setBusy(false);} }
  return <section style={{padding:24,background:'#fff',border:'1px solid #dce6f1',borderRadius:12,marginTop:24}} aria-label="资讯来源与定时更新设置"><h2>贸易资讯 · 来源与定时更新</h2><p>使用原任务调度器定期采集公开资讯。更新周期 15–1440 分钟；页面刷新只读取缓存，不触发 AI。</p>
    {error&&<Alert type="error" title={error}/ >}{message&&<Alert type="success" title={message}/>}
    {draft&&<div style={{display:'grid',gap:16,maxWidth:680}}><Checkbox checked={draft.enabled} disabled={busy} onChange={e=>setDraft({...draft,enabled:e.target.checked})}>启用定期采集</Checkbox>
      <label>资讯来源<Select aria-label="资讯来源" style={{display:'block',width:'100%'}} value={draft.provider} disabled={busy} onChange={provider=>setDraft({...draft,provider})} options={[{value:'wto',label:'WTO news · 官方公开 RSS'},{value:'bocha',label:'博查 · 网页检索（需密钥与供应商额度）'}]}/></label>
      <label>更新间隔（分钟）<InputNumber aria-label="资讯更新间隔" min={15} max={1440} precision={0} value={draft.intervalMinutes} disabled={busy} onChange={value=>{if(value)setDraft({...draft,intervalMinutes:value});}}/></label>
      {draft.provider==='bocha'&&<><label>检索主题<Input aria-label="博查检索主题" maxLength={200} value={draft.searchQuery} disabled={busy} onChange={e=>setDraft({...draft,searchQuery:e.target.value})}/></label><Alert type="info" title="密钥通过原密钥中心管理" description="在原密钥中心建立本项目引用，再用项目配置 itrade.news.apiKey 绑定 secretRef。此页不接收或展示密钥。未配置时采集会明确失败；供应商搜索可能计费。"/></>}
      <p><Link href="/auth/configuration">配置资讯检索凭据引用</Link> · 选择“资讯检索凭据 SecretRef”；需要原配置及密钥管理权限。</p>
      <p>配置版本 {snapshot?.version} · 最近采集来源：{snapshot?.status?.provider==='wto'?'WTO news':snapshot?.status?.provider==='bocha'?'博查':'尚无'} · 状态：{snapshot?.status?.status??'尚未采集'} · 最近成功：{snapshot?.status?.last_success_at??'无'}{snapshot?.status?.error_code?' · '+snapshot.status.error_code:''}</p>
      <div style={{display:'flex',gap:12,flexWrap:'wrap'}}><Button type="primary" disabled={busy||!draft.searchQuery.trim()} onClick={()=>void save()}>保存资讯配置</Button><Button disabled={busy} onClick={()=>void collect()}>立即采集</Button><Button disabled={busy} onClick={()=>void load()}>重新加载配置与状态</Button></div></div>}
  </section>;
}
