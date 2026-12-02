"use client";
import {PageHeading} from "@aij/ui";
import {Alert,Button,Descriptions,Spin,Tag} from "antd";
import type {ITradeHostContext,ITradeLoadState} from "@aij/contracts";
import Link from "next/link";
import {useRouter} from "next/navigation";
import {useCallback,useEffect,useState} from "react";
import {AdminShell,useAdmin} from "../../../components/admin-shell";
import {hostError} from "../../../ai-itrade/_host/adapters";
import {ITradeAdminOverview} from "../../../ai-itrade/_components/admin-overview";
import {syntheticAdminOverviewPreviewProps} from "../../../ai-itrade/_components/admin-overview/preview";
import styles from "./project-host.module.css";
import {AdminEnterpriseOverview} from "./_components/business-overview";
import type {LedgerKind} from "./_components/business-ledger/types";
export function ITradeAdminHost({preview=false,allowPreview=false}:{preview?:boolean;allowPreview?:boolean}){
 return <AdminShell permission="plugin.ai-itrade.project.view" unavailableMessage="管理员身份服务尚未装载，请重新检查。"><ProjectOverview preview={preview} allowPreview={allowPreview}/></AdminShell>;
}
/** Composition only; original context and per-feature ledger owners determine access and totals. */
export function ProjectOverview({preview=false,allowPreview=false}:{preview?:boolean;allowPreview?:boolean}){
 const {request,menus,permissions,session}=useAdmin(),router=useRouter();
 const allowedKinds:LedgerKind[]=(["marketing","trade"] as const).filter(kind=>permissions.effectivePermissions.includes(`plugin.ai-itrade.${kind}-ledger.view`));
 const [state,setState]=useState<ITradeLoadState<ITradeHostContext>>({data:null,loading:true,error:null});
 const load=useCallback(async(signal?:AbortSignal)=>{setState({data:null,loading:true,error:null});try{const data=await request<ITradeHostContext>("/plugins/ai-itrade/admin/context","GET",undefined,signal);if(!signal?.aborted)setState({data,loading:false,error:null});}catch(error){if(!signal?.aborted)setState({data:null,loading:false,error:hostError(error)});}},[request]);
 useEffect(()=>{const control=new AbortController(),initial=setTimeout(()=>void load(control.signal),0);return()=>{clearTimeout(initial);control.abort();};},[load]);
 const flatten=(nodes:typeof menus):typeof menus=>nodes.flatMap(node=>[...(node.path?[node]:[]),...flatten(node.children)]);
 const links=[...new Map(flatten(menus).filter(node=>node.path!=="/admin/plugins/ai-itrade").map(node=>[node.path,node])).values()],business=links.filter(node=>node.path?.startsWith("/admin/plugins/ai-itrade/")),platform=links.filter(node=>node.path?.startsWith("/auth/"));
 return <div className={styles.host}>
 {allowPreview&&<nav className={styles.previewNav} aria-label="项目概览预览模式"><span>{preview?"合成数据 · 组件测试预览":"当前真实管理会话"}</span><Link href={preview?"/admin/plugins/ai-itrade":"/admin/plugins/ai-itrade/preview"}>{preview?"返回真实项目":"查看组件测试预览"}</Link></nav>}
 {preview&&state.data?<ITradeAdminOverview {...syntheticAdminOverviewPreviewProps}/>:<>
 <PageHeading eyebrow="项目概览" title={state.data?.project.name??"项目工作台"} description="从真实授权台账进入业务，配置与操作均可追溯。" actions={<Button onClick={()=>void load()} loading={state.loading}>刷新项目</Button>}/>
 {state.error&&<Alert type="error" showIcon title={state.error.message} description={state.error.correlationId?"关联 ID："+state.error.correlationId:undefined}/>}
 {state.loading&&<div role="status"><Spin size="small"/> 正在读取项目上下文</div>}
 {state.data&&<><section className={styles.contextPanel} aria-label="当前项目"><Descriptions size="small" column={{xs:1,sm:2,lg:3}} items={[
 {key:"project",label:"当前项目",children:state.data.project.name},{key:"plugin",label:"插件",children:<><Tag color={state.data.plugin.enabled?"green":"default"}>{state.data.plugin.enabled?"已启用":"未启用"}</Tag><code>{state.data.plugin.code}</code></>},{key:"scope",label:"管理范围",children:state.data.currentScope.name}]}/></section>
 <AdminEnterpriseOverview request={request} identityKey={session.user.id+":"+session.csrfToken} allowedKinds={allowedKinds} onOpenLedger={({kind,enterpriseId})=>router.push(`/admin/plugins/ai-itrade/records/${kind}?enterpriseId=${encodeURIComponent(enterpriseId)}`)}/></>}
 <section className={styles.entryPanel} aria-label="业务管理入口"><h2>业务管理与治理</h2><p>仅显示此账号由服务器返回的可用入口；业务详情继续独立验证企业及功能权限。</p><nav className={styles.entries} aria-label="业务管理快捷入口">{business.map(node=><Link key={node.id} href={node.path!} prefetch={false}><strong>{node.title}</strong><span>查看与管理 ↗</span></Link>)}</nav>{!business.length&&<p>此账号暂无其他业务管理入口。</p>}</section>
 <section className={styles.entryPanel} aria-label="平台管理入口"><h2>平台管理能力</h2><p>统一使用原账号、权限、配置、文件和运行服务。</p><nav className={styles.entries} aria-label="平台管理快捷入口">{platform.map(node=><Link key={node.id} href={node.path!} prefetch={false}><strong>{node.title}</strong><span>进入管理 ↗</span></Link>)}</nav></section>
 <p className={styles.note}>知识资料、行业导入与问答在客户门户按有效成员及来源权限使用。此管理台尚未提供跨身份知识正文、行业成果或验收测量维护入口；未接入的全局统计不显示为 0。</p>
 </>}</div>;
}
