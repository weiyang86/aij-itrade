"use client";
// Composes original Foundation list/feedback/Table and original Runtime owner; no task truth copy.
import {useState} from 'react';
import {PageHeading} from '@aij/ui';
import {Alert,Button,Popconfirm,Select,Space,Table,Tabs,Tag} from 'antd';
import {useAdmin} from './admin-shell';
import {ManagementAlert,useAdminList} from './admin-list';
import {requestMessage} from './admin-api';
type Row={id:string;jobType?:string;eventType?:string;pluginCode?:string|null;producer?:string;status:string;attempts:number;maxAttempts:number;createdAt:string;completedAt?:string|null;hasError:boolean};
function RuntimeList({kind}:{kind:'jobs'|'outbox'}){
 const path='/admin/runtime/'+kind,list=useAdminList<Row>(path),{request,can}=useAdmin();
 const [pending,setPending]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const statuses=kind==='jobs'?['pending','running','retry','completed','failed','dead','cancelled']:['pending','processing','retry','processed','dead'];
 const labels:Record<string,string>={pending:'待执行',running:'执行中',processing:'处理中',retry:'等待重试',completed:'已完成',processed:'已处理',failed:'失败',dead:'已终止',cancelled:'已取消'};
 async function action(row:Row,command:'retry'|'cancel'){if(pending||!can('admin.runtime.manage'))return;setPending(true);setError('');setNotice('');try{await request(path+'/'+encodeURIComponent(row.id)+'/'+command,'POST');setNotice('操作已由原运行服务记录，请查看最新状态。');list.reload();}catch(e){setError(requestMessage(e));}finally{setPending(false);}}
 return <><ManagementAlert error={error||list.error} success={notice}/><div className="admin-list-tools"><Space wrap><Select aria-label="任务状态" allowClear placeholder="全部状态" value={list.status} onChange={list.filter} style={{width:150}} options={statuses.map(value=>({value,label:labels[value]}))}/><Button onClick={list.reload} disabled={pending}>刷新记录</Button></Space><span>当前范围共 {list.data.total} 条</span></div>
 <div className="admin-table-panel"><Table<Row> rowKey="id" dataSource={list.data.items} loading={list.loading} scroll={{x:1050}} pagination={{current:list.page,pageSize:list.pageSize,total:list.data.total,onChange:list.paginate,showSizeChanger:true}} columns={[
 {title:'编号',dataIndex:'id',width:240,render:v=><code>{v}</code>},{title:kind==='jobs'?'任务类型':'事件类型',render:(_,r)=>r.jobType??r.eventType,width:220},{title:'归属',render:(_,r)=>r.pluginCode??r.producer??'系统运行',width:150},{title:'状态',dataIndex:'status',render:v=><Tag color={['completed','processed'].includes(v)?'green':['dead','failed'].includes(v)?'red':'blue'}>{labels[v]??v}</Tag>,width:110},{title:'尝试次数',render:(_,r)=>`${r.attempts}/${r.maxAttempts}`,width:100},{title:'创建时间',dataIndex:'createdAt',render:v=>new Date(v).toLocaleString('zh-CN',{hour12:false}),width:180},{title:'失败摘要',render:(_,r)=>r.hasError?'原运行记录包含失败；不展示原始异常或私有载荷。':'无已记录失败',width:200},
 {title:'操作',width:180,render:(_,r)=><Space wrap>{((kind==='jobs'&&['dead','failed','cancelled'].includes(r.status))||(kind==='outbox'&&['dead','retry'].includes(r.status)))&&<Popconfirm title="通过原运行机制重试此记录？" description="重试可能执行业务副作用；仅在明确核对后确认。" onConfirm={()=>action(r,'retry')}><Button size="small" disabled={pending||!can('admin.runtime.manage')}>重试</Button></Popconfirm>}{kind==='jobs'&&['pending','retry'].includes(r.status)&&<Popconfirm title="取消此待执行任务？" onConfirm={()=>action(r,'cancel')}><Button size="small" disabled={pending||!can('admin.runtime.manage')}>取消</Button></Popconfirm>}</Space>}
 ]}/></div></>;
}
export function AdminRuntimeOperations(){const [kind,setKind]=useState<'jobs'|'outbox'>('jobs');return <><PageHeading eyebrow="运行治理" title="异步任务与事件" description="读取原Job与Outbox的真实状态和次数；重试及取消仍由原运行服务校验。"/><Alert type="info" title="此页面不创建或复制任务，不展示原始业务载荷。重试可能产生副作用，本批验收只查询，不触发模型或外部投递。"/><Tabs activeKey={kind} onChange={value=>setKind(value as typeof kind)} items={[{key:'jobs',label:'任务运行'},{key:'outbox',label:'事件投递'}]}/><RuntimeList key={kind} kind={kind}/></>;}
