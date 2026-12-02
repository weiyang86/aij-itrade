"use client";
import Link from 'next/link';
import type {ReactNode} from 'react';
import styles from './itrade-admin-workspace.module.css';
type Menu={id:string;title:string;path:string|null;children:Menu[]};
const sections=[['','项目概览'],['/plugin-settings','插件设置'],['/enterprise-ledger','企业与账号'],['/admin-access-review','授权复核'],['/model-operations','模型运行'],['/communication-settings','渠道设置'],['/records/marketing','营销任务'],['/records/trade','贸易文档'],['/records/campaigns','活动发布'],['/records/leads','线索台账'],['/business-audit','业务审计']] as const;
export function ITradePluginWorkspace({pathname,menus,identityLabel,children}:{pathname:string;menus:Menu[];identityLabel:string;children:ReactNode}){
 const paths=new Set<string>();const visit=(items:Menu[])=>{for(const item of items){if(item.path)paths.add(item.path);visit(item.children);}};visit(menus);
 return <div className={styles.workspace}><header className={styles.heading}><div><p className={styles.eyebrow}>国际数字贸易项目 / 业务插件</p><h1>AI-iTrade</h1><p>企业业务、渠道配置与治理记录</p></div><Link className={styles.clientLink} href="/ai-itrade">打开客户门户 ↗</Link></header>
 <div className={styles.panel}><div className={styles.identity}><span className={styles.symbol} aria-hidden="true">iT</span><div><strong>{identityLabel}</strong><p>管理员会话 · 业务数据按显式企业授权读取</p></div><span className={styles.scope}>当前授权范围</span></div>
 <nav className={styles.tabs} aria-label="AI-iTrade 插件栏目">{sections.flatMap(([suffix,label])=>{const href='/admin/plugins/ai-itrade'+suffix;return paths.has(href)?<Link key={href} href={href} prefetch={false} aria-current={pathname===href?'page':undefined}>{label}</Link>:[];})}</nav>
 <div className={styles.content}>{children}</div></div></div>;
}
