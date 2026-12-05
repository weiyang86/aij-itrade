"use client";

import { PageHeading } from "@aij/ui";
import { Alert, Button, Descriptions, Empty, Form, Modal, Pagination, Radio, Select, Space, Spin, Table, Tag } from "antd";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { ReactNode } from "react";
import { createAdminCampaignLeadsStore, permitted } from "./state";
import type { CampaignLeadsStore, FeatureState, LedgerState } from "./state";
import type { AdminCampaignLeadsProps, CampaignDetail, CampaignSummary, LeadDetail, LeadSummary, LedgerKind, SourceReference } from "./types";
import styles from "./admin-campaign-leads.module.css";

const names = { campaign: "活动", lead: "线索" };
const leadLabels = { new: "新线索", contacted: "已联系", qualified: "已确认意向", closed: "已关闭" };
const reviewLabels = { pending: "待审核", approved: "已批准", returned: "已退回" };
const validityLabels = { valid: "当前有效", invalid: "当前无效", unknown: "当前有效性未知" };
const time = (value: string | null) => value === null ? "未记录" : new Date(value).toLocaleString("zh-CN", { hour12: false });
const wrap = (value: ReactNode) => <span className={styles.wrap}>{value}</span>;
const isCampaign = (row: CampaignSummary | LeadSummary): row is CampaignSummary => "heading" in row;
const present = (value: string | null) => value ?? "未提供";
function Notice({ message }: { message: string }) { return message ? <Alert type="error" showIcon role="alert" title={message} /> : null; }

/** Feature fragment for the original client AdminShell/useAdmin host; never a new shell. */
export function AdminCampaignLeads(props: AdminCampaignLeadsProps) {
  const key = JSON.stringify([props.identityKey, props.allowedKinds, props.canViewCampaigns, props.canViewLeads,
    props.initialKind, props.initialEnterpriseId, props.initialRecordId, !!props.api]);
  return <LedgerSession key={key} {...props} />;
}
function LedgerSession(props: AdminCampaignLeadsProps) {
  const [store] = useState(() => createAdminCampaignLeadsStore(props.api, props, props));
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  useEffect(() => { store.setApi(props.api); }, [props.api, store]);
  useEffect(() => {
    store.activate(); const start = setTimeout(() => void store.directory(store.getSnapshot().kind), 0);
    return () => { clearTimeout(start); store.dispose(); };
  }, [store]);
  return <AdminCampaignLeadsView props={props} state={state} store={store} />;
}
export function AdminCampaignLeadsView({ props, state, store }: { props: AdminCampaignLeadsProps; state: LedgerState; store: CampaignLeadsStore }) {
  const kind = state.kind, s = state[kind], label = names[kind], available = ["campaign", "lead"].filter(k => permitted(props, k as LedgerKind));
  const enabled = !!props.api && permitted(props, kind), root = useRef<HTMLDivElement>(null), returnId = useRef("");
  useEffect(() => { if (s.detailId) returnId.current = s.detailId; }, [s.detailId]);
  const e = s.directory?.enterprises.find(v => v.id === s.enterpriseId), ready = enabled && !!e && !s.directoryLoading && !s.rejected;
  return <div className={styles.root} ref={root}>
    <PageHeading eyebrow="AI-iTrade · 只读台账" title={`${label}台账`} description="按当前功能授权与企业范围，核对原业务记录、来源版本和安全审计元数据。"
      actions={<Space wrap><Button onClick={() => void store.directory(kind)} loading={s.directoryLoading} disabled={!enabled}>重新验证并读取</Button><Button disabled>导出暂不可用</Button></Space>} />
    <p className="admin-help">导出尚无可信接口合同。联系人仅显示脱敏占位，不提供原联系信息或跟进备注。</p>
    {!props.api && <Alert type="warning" showIcon title="原 Admin 接口尚未接入，读取不可用。" />}
    {!available.length && <Empty description="当前账号没有此路由对应的台账查看权限。" />}
    {available.length > 1 && <Radio.Group aria-label="选择台账功能" value={kind} onChange={event => store.selectKind(event.target.value)}
      options={available.map(k => ({ value: k, label: `${names[k as LedgerKind]}台账` }))} />}
    {enabled && <>
      <section className={`admin-table-panel ${styles.panel}`} aria-label={`${label}功能授权企业`}>
        <div className={styles.heading}><h2>选择授权企业</h2><span className="admin-help">企业目录仅适用于{label}台账</span></div>
        <Notice message={s.directoryError} />
        <Form layout="vertical"><Form.Item label={`${label}台账授权企业`} htmlFor={`ledger-${kind}-enterprise`}>
          <Select id={`ledger-${kind}-enterprise`} className={styles.select} value={s.enterpriseId || undefined}
            placeholder="请选择当前授权企业" loading={s.directoryLoading} disabled={s.directoryLoading || !s.directory}
            options={s.directory?.enterprises.map(v => ({ value: v.id, label: v.name })) ?? []}
            notFoundContent={s.directoryLoading ? <Spin size="small" /> : <Empty description={s.directoryError ? "目录读取失败，请重新验证" : "此功能暂无授权企业"} />}
            onChange={value => void store.choose(kind, value)} />
        </Form.Item></Form>
        {s.enterpriseId && <div className={styles.wrap}><span>{e?.name ?? "保留的企业选择（尚未重新验证）"}</span><div className={styles.identifier}>{s.enterpriseId}</div>{e?.synthetic && <Tag>合成企业</Tag>}</div>}
      </section>
      {s.enterpriseId && <section className={`admin-table-panel ${styles.panel}`} aria-label={`${label}记录列表`}>
        <div className={styles.heading}><h2>原{label}记录</h2><Button onClick={() => void store.list(kind)} loading={s.loading} disabled={!ready}>刷新{label}列表</Button></div>
        <Notice message={s.error} />
        <div className={styles.desktop}><Table<CampaignSummary | LeadSummary> rowKey="id" size="small" className={styles.table}
          dataSource={s.rows?.items ?? []} loading={s.loading || s.directoryLoading} scroll={{ x: 900 }} pagination={false}
          locale={{ emptyText: <Empty description={emptyMessage(s, label)} /> }} columns={[
            { title: `${label}记录 / 版本`, key: "record", width: 250, render: (_, r) => <><strong className={styles.wrap}>{isCampaign(r) ? r.heading : r.id}</strong><div className={styles.identifier}>{r.id} · v{r.revision}</div>{r.synthetic && <Tag>合成记录</Tag>}</> },
            { title: kind === "campaign" ? "来源任务 / 结果版本" : "联系人（脱敏）", key: "source", width: 240,
              render: (_, r) => isCampaign(r) ? <>{wrap(r.marketingTaskId)}<div>选定任务 v{r.sourceTaskRevision} · 结果 v{r.resultRevision}</div><div className={styles.identifier}>{r.generationId}</div></> : <>{present(r.maskedName)}<div>{present(r.maskedEmail)}</div><div>{present(r.maskedPhone)}</div></> },
            { title: "原记录状态", key: "state", width: 220, render: (_, r) => isCampaign(r) ? <CampaignStatus campaign={r} /> : <Tag>{leadLabels[r.status]}</Tag> },
            { title: "更新时间", key: "time", width: 180, render: (_, r) => time(r.updatedAt) },
            { title: "详情", key: "detail", width: 110, render: (_, r) => <DetailButton kind={kind} id={r.id} disabled={!ready} store={store} /> },
          ]} /></div>
        <div className={styles.mobile}>
          {s.loading || s.directoryLoading ? <div role="status"><Spin size="small" /> 正在读取{label}…</div>
            : !s.rows?.items.length ? <Empty description={emptyMessage(s, label)} /> : <ul className={styles.mobileRows} aria-label={`${label}记录`}>
              {s.rows.items.map(r => <li key={r.id} className={styles.mobileRow}>
                <strong className={styles.wrap}>{isCampaign(r) ? r.heading : r.id}</strong><div className={styles.identifier}>{r.id} · v{r.revision}</div>
                {r.synthetic && <Tag>合成记录</Tag>}{isCampaign(r) ? <CampaignStatus campaign={r} /> : <><Tag>{leadLabels[r.status]}</Tag><span>联系人：{present(r.maskedName)} / {present(r.maskedEmail)} / {present(r.maskedPhone)}</span></>}
                <span className={styles.wrap}>来源任务：{r.marketingTaskId}</span><span>更新：{time(r.updatedAt)}</span><DetailButton kind={kind} id={r.id} disabled={!ready} store={store} />
              </li>)}
            </ul>}
        </div>
        <Pagination className={styles.pagination} current={s.page} pageSize={20} total={s.rows?.total ?? 0} showSizeChanger={false}
          disabled={!ready || s.loading} onChange={p => void store.list(kind, p)} showTotal={total => s.rows ? `当前企业共 ${total} 条${label}记录` : "尚未读取总数"} />
      </section>}
      <Alert type="info" showIcon title={kind === "campaign" ? "历史发布状态与当前有效性分别核对" : "线索状态是原业务记录状态"}
        description={kind === "campaign" ? "历史已发布不代表当前仍有效；当前有效性以原发布服务返回的判断为准，未知时不作有效承诺。" : "本页不计算独立客户数。关联活动正文需要活动台账权限，并在活动台账中按企业单独读取。"} />
    </>}
    <Modal open={enabled && !!s.detailId && !s.rejected} title={`${label}详情与来源`} footer={null} width={920}
      onCancel={() => store.closeDetail(kind)} destroyOnHidden focusable={{ focusTriggerAfterClose: true }} className={styles.dialog}
      afterClose={() => {
        const buttons = root.current?.querySelectorAll<HTMLButtonElement>("[data-ledger-detail]");
        const trigger = buttons && [...buttons].find(b => b.dataset.ledgerDetail === returnId.current && b.offsetParent !== null);
        (trigger ?? root.current?.querySelector<HTMLButtonElement>("button:not(:disabled)"))?.focus();
      }}>
      <div className={styles.root}>
        <Space wrap><Button onClick={() => void store.detail(kind)} loading={s.detailLoading} disabled={!ready}>读取最新详情</Button><Button onClick={() => store.closeDetail(kind)}>关闭详情（Escape）</Button></Space>
        <Notice message={s.detailError} />
        {s.detailLoading && <div role="status"><Spin size="small" /> 正在读取并验证详情…</div>}
        {!s.detail && !s.detailLoading && <Empty description="未读取到有效详情，请重试或核对企业范围。" />}
        {s.detail && <>
          {"campaign" in s.detail ? <CampaignDetails value={s.detail} props={props} /> : <LeadDetails value={s.detail} />}
          <section aria-label="安全审计元数据">
            <div className={styles.heading}><h2>安全审计元数据</h2><Button onClick={() => void store.audit(kind)} loading={s.auditLoading} disabled={!ready || s.detailLoading}>刷新审计</Button></div>
            <Notice message={s.auditError} />
            {s.auditLoading ? <div role="status"><Spin size="small" /> 正在读取审计…</div> : !s.audit?.items.length ? <Empty description={s.auditError ? "审计读取失败，可重试" : "此记录暂无可见审计元数据"} /> : <ul className={styles.mobileRows}>{s.audit.items.map(a => <li key={a.id} className={styles.mobileRow}>
              <strong className={styles.wrap}>{a.action} · {a.status}</strong><span>{time(a.createdAt)}</span>
              <span className={styles.identifier}>审计 {a.id} · 关联 {a.correlationId ?? "未记录"} · 操作者 {a.actorId ?? "未记录"}</span>
              {a.correlationId && props.onBusinessAudit && a.action.startsWith("marketing-task.") && <Button size="small"
                onClick={() => props.onBusinessAudit?.((s.detail && "campaign" in s.detail ? s.detail.campaign.enterpriseId : (s.detail as LeadDetail).lead.enterpriseId), a.correlationId!)}>按CID查询企业业务审计</Button>}
            </li>)}</ul>}
            <Pagination className={styles.pagination} simple hideOnSinglePage current={s.auditPage} pageSize={20} total={s.audit?.total ?? 0} showSizeChanger={false}
              disabled={!ready || s.auditLoading || s.detailLoading} onChange={p => void store.audit(kind, p)} />
          </section>
        </>}
      </div>
    </Modal>
  </div>;
}
function emptyMessage(s: FeatureState, label: string) {
  return s.directoryLoading || s.loading ? `正在读取${label}` : s.directoryError || s.error || s.rejected ? "读取未成功，请重新验证或重试" : s.rows ? `当前企业暂无${label}记录` : "请选择并验证企业后读取";
}
function DetailButton({ kind, id, disabled, store }: { kind: LedgerKind; id: string; disabled: boolean; store: CampaignLeadsStore }) {
  return <Button data-ledger-detail={id} disabled={disabled} aria-label={`查看${names[kind]} ${id}`} onClick={() => void store.detail(kind, id)}>查看详情</Button>;
}
function CampaignStatus({ campaign: c }: { campaign: CampaignSummary }) {
  return <><Tag>草稿（原活动状态）</Tag><div>审核：{c.review ? reviewLabels[c.review.decision] : "暂无记录"}</div>
    {c.publication ? <><div>历史：{c.publication.historicalState === "published" ? "已发布" : "已撤回"}</div><Tag color={c.publication.currentValidity === "valid" ? "green" : "default"}>{validityLabels[c.publication.currentValidity]}</Tag></> : <div>发布：暂无记录</div>}</>;
}
function Source({ source, props }: { source: SourceReference; props: AdminCampaignLeadsProps }) {
  return <span className={styles.wrap}>{source.id}{source.revision !== undefined && ` · v${source.revision}`}
    {props.onOpenSource && props.canOpenSource?.(source) === true && <Button type="link" onClick={() => props.onOpenSource?.(source)}>查看原来源</Button>}</span>;
}
export function CampaignDetails({ value: v, props }: { value: CampaignDetail; props: AdminCampaignLeadsProps }) {
  const c = v.campaign, p = c.publication, r = c.review;
  const source = (kind: SourceReference["kind"], id: string, revision?: number) => <Source props={props} source={{ kind, id, revision, enterpriseId: c.enterpriseId }} />;
  return <>
    <Descriptions bordered column={1} size="small" items={[
      { key: "id", label: "活动 / 当前版本", children: wrap(`${c.id} · v${c.revision}`) }, { key: "enterprise", label: "原企业", children: wrap(c.enterpriseId) },
      { key: "synthetic", label: "记录标识", children: c.synthetic ? "合成记录" : "原业务记录" },
      { key: "task", label: "来源任务 / 选定版本", children: source("marketing-task", c.marketingTaskId, c.sourceTaskRevision) },
      { key: "taskCurrent", label: "任务当前版本", children: `v${c.taskCurrentRevision}（与选定版本分别记录）` },
      { key: "result", label: "原生成 / 结果版本", children: source("marketing-result", c.generationId, c.resultRevision) },
      { key: "state", label: "原活动 / 审核 / 发布", children: <CampaignStatus campaign={c} /> },
      { key: "created", label: "创建 / 更新", children: `${time(c.createdAt)} / ${time(c.updatedAt)}` },
      { key: "review", label: "审核引用", children: r ? <>{source("campaign-review", r.id)}<div>活动 v{r.campaignRevision} · {reviewLabels[r.decision]}</div><div>提交 {time(r.submittedAt)} · 决定 {time(r.decidedAt)}</div><div className={styles.identifier}>审核人 {r.reviewerMemberId ?? "未记录"}</div></> : "暂无审核记录" },
      { key: "publication", label: "发布引用 / 历史状态", children: p ? <>{source("campaign-publication", p.id)}<div>活动 v{p.campaignRevision}{p.reviewId ? <> · 审核 {wrap(p.reviewId)}</> : " · 直接发布"}</div><div>历史{p.historicalState === "published" ? "已发布" : "已撤回"}</div><div>发布 {time(p.publishedAt)} · 撤回 {time(p.withdrawnAt)}</div></> : "暂无发布记录" },
      { key: "validity", label: "原服务当前有效性", children: p ? <>{validityLabels[p.currentValidity]}<div className={styles.wrap}>原因：{p.reason}</div></> : "无发布记录，未提供有效性判断" },
    ]} />
    <section><h2>原活动当前保存版本</h2><h3 className={styles.wrap}>{v.template.heading}</h3><p className={styles.prose}>{v.template.body}</p><p className={styles.prose}>行动文案：{v.template.ctaText}</p></section>
    <section><h2>选定结果版本正文</h2><div className={styles.identifier}>{v.sourceResult.generationId} · 结果 v{v.sourceResult.resultRevision}</div><p className={styles.prose}>{v.sourceResult.text}</p></section>
  </>;
}
export function LeadDetails({ value: { lead: l } }: { value: LeadDetail }) {
  return <Descriptions bordered column={1} size="small" items={[
    { key: "id", label: "线索 / 原版本", children: wrap(`${l.id} · v${l.revision}`) }, { key: "enterprise", label: "原企业", children: wrap(l.enterpriseId) },
    { key: "synthetic", label: "记录标识", children: l.synthetic ? "合成记录" : "原业务记录" },
    { key: "name", label: "姓名（脱敏）", children: present(l.maskedName) }, { key: "email", label: "邮箱（脱敏）", children: present(l.maskedEmail) }, { key: "phone", label: "电话（脱敏）", children: present(l.maskedPhone) },
    { key: "task", label: "来源任务", children: wrap(l.marketingTaskId) }, { key: "campaign", label: "关联活动", children: wrap(l.campaignId) }, { key: "publication", label: "关联发布", children: l.publicationId ? wrap(l.publicationId) : "手工录入" },
    { key: "status", label: "原线索状态", children: leadLabels[l.status] }, { key: "followup", label: "跟进状态 / 时间", children: `${leadLabels[l.followup.state]} / ${time(l.followup.changedAt)}` },
    { key: "actor", label: "跟进操作者", children: wrap(l.followup.actorMemberId ?? "未记录") }, { key: "created", label: "创建 / 更新", children: `${time(l.createdAt)} / ${time(l.updatedAt)}` },
  ]} />;
}
