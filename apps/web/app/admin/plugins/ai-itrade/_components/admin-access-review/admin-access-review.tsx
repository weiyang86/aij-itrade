"use client";

import { PageHeading } from "@aij/ui";
import { Alert, Button, Descriptions, Empty, Form, Input, Modal, Pagination, Radio, Select, Space, Spin, Table, Tag } from "antd";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createAdminAccessReviewStore, reviewDenial, type AdminAccessReviewStore, type ReviewState } from "./state";
import type { AccessRequest, AdminAccessReviewProps, Authority } from "./types";
import styles from "./admin-access-review.module.css";

const time = (value: string) => new Date(value).toLocaleString("zh-CN", { hour12: false });
const labels = { pending: "待复核 · 尚未授权", approved: "已批准 · 历史结果", returned: "已退回 · 本次未授权" };
const wrap = (value: string) => <span className={styles.wrap}>{value}</span>;
const person = (p: AccessRequest["target"]) => <>{p.displayName}<div className={styles.identifier}>{p.sysUserId}</div></>;

/** Controlled feature fragment only: render inside original AdminShell/useAdmin host. */
export function AdminAccessReview(props: AdminAccessReviewProps) {
  return <ReviewSession key={JSON.stringify([props.identityKey, props.sysUserId, props.canView, props.canRequest, props.canReview, !!props.api])} {...props} />;
}
function ReviewSession(props: AdminAccessReviewProps) {
  const [store] = useState(() => createAdminAccessReviewStore(props.api, props));
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  const [now, setNow] = useState(Date.now);
  useEffect(() => { store.setApi(props.api); }, [props.api, store]);
  useEffect(() => {
    store.activate();
    const initial = setTimeout(() => void store.directory(), 0), clock = setInterval(() => setNow(Date.now()), 1000);
    return () => { clearTimeout(initial); clearInterval(clock); store.dispose(); };
  }, [store]);
  return <AdminAccessReviewView state={state} store={store} authority={props} connected={!!props.api} now={now} />;
}
export function AdminAccessReviewView({ state: s, store, authority, connected, now }: {
  state: ReviewState; store: AdminAccessReviewStore; authority: Authority; connected: boolean; now: number;
}) {
  const enabled = connected && (authority.canView ?? (authority.canRequest || authority.canReview)), busy = !!s.saving;
  const root = useRef<HTMLDivElement>(null), returnRequest = useRef("");
  useEffect(() => { if (s.detailId) returnRequest.current = s.detailId; }, [s.detailId]);
  const writable = enabled && !s.accessRejected && !busy, e = s.enterprise;
  const targetCurrent = !!s.targets?.items.some(t => t.sysUserId === s.selectedTarget?.sysUserId);
  const denial = reviewDenial(s.detail, authority, now);
  const refresh = async () => { await store.directory(); if (e) await Promise.all([store.targets(), store.requests(), store.detail()]); };
  return <div className={styles.root} ref={root}>
    <PageHeading eyebrow="AI-iTrade · 企业访问授权" title="企业访问授权复核"
      description="在当前明确授权的企业内，为原管理员提交只读访问申请，由另一名有权管理员独立复核。"
      actions={<Button onClick={() => void refresh()} loading={s.directoryLoading} disabled={!enabled || busy}>重新读取与验证访问</Button>} />
    <Alert type="info" showIcon title="申请范围固定为企业访问 read"
      description="不授予功能、操作、导出或复核权限。待复核不代表权限；批准记录也不证明当前仍可访问，刷新或重新登录后仍由原授权体系校验。申请有效期以服务端显示为准，受原申请会话到期时间限制。" />
    {!connected && <Alert type="warning" showIcon title="原 Admin 接口尚未接入，读取与提交不可用。" />}
    {connected && !enabled && <Empty description="当前账号没有企业访问复核查看权限。" />}
    {s.accessRejected && <Alert type="warning" showIcon title="原访问校验未通过，服务端内容已清除；请重新验证访问或重新登录。" />}
    {s.mutationError && <Alert type="error" showIcon role="alert" title={s.mutationError} />}
    {s.receipt && <div role="status"><Alert type="success" showIcon title={s.receipt} /></div>}
    {enabled && <>
      <section className={`admin-table-panel ${styles.panel}`} aria-label="当前授权企业">
        <h2>1. 选择当前授权企业</h2>
        <ErrorNotice message={s.directoryError} />
        <Form layout="vertical">
          <Form.Item label="当前授权企业（每页 20 家）" htmlFor="access-review-enterprise">
            <Select id="access-review-enterprise" placeholder="请选择当前授权企业" value={e?.enterpriseId}
              loading={s.directoryLoading} disabled={!writable || s.directoryLoading} className={styles.select}
              notFoundContent={s.directoryLoading ? <Spin size="small" /> : <Empty description={s.directoryError ? "企业读取失败，请重新读取" : "暂无当前授权企业"} />}
              options={s.enterprises?.items.map(v => ({ value: v.enterpriseId, label: v.name })) ?? []}
              onChange={value => { const item = s.enterprises?.items.find(v => v.enterpriseId === value); if (item) void store.choose(item); }} />
          </Form.Item>
        </Form>
        <Pagination simple current={s.directoryPage} pageSize={20} total={s.enterprises?.total ?? 0} showSizeChanger={false}
          disabled={!writable || s.directoryLoading} onChange={p => void store.directory(p)} />
        {e && <Descriptions column={1} size="small" className={styles.summary} items={[
          { key: "name", label: "当前企业", children: e.name }, { key: "id", label: "企业编号", children: wrap(e.enterpriseId) },
          { key: "workspace", label: "原 Workspace", children: wrap(e.workspaceId) },
          { key: "synthetic", label: "企业标识", children: e.synthetic ? <Tag>合成企业</Tag> : "原企业记录" },
        ]} />}
      </section>
      {e && !s.accessRejected && <>
        {authority.canRequest && <section className={`admin-table-panel ${styles.panel}`} aria-label="提交企业访问申请">
          <div className={styles.heading}><h2>2. 提交只读访问申请</h2><Button onClick={() => void store.targets()} loading={s.targetsLoading} disabled={busy}>刷新目标</Button></div>
          <ErrorNotice message={s.targetsError} />
          <Form layout="vertical" onFinish={() => void store.create()}>
            <Form.Item label="目标管理员（原 SysUser）" htmlFor="access-review-target" extra="请在当前目标页核对目标。只展示服务端允许的最小身份；是否可新增授权及当前原 grant 状态由服务端重新检查。">
              <Select id="access-review-target" placeholder="请选择目标管理员" value={s.selectedTarget?.sysUserId}
                loading={s.targetsLoading} disabled={!writable || s.targetsLoading || s.createAttempted} className={styles.select}
                notFoundContent={s.targetsLoading ? <Spin size="small" /> : <Empty description={s.targetsError ? "目标读取失败，请刷新目标" : "暂无可申请目标"} />}
                options={s.targets?.items.map(v => ({ value: v.sysUserId, label: v.displayName })) ?? []} onChange={store.selectTarget} />
              {s.selectedTarget && <div className={styles.identifier}>{s.selectedTarget.displayName} · {s.selectedTarget.sysUserId}</div>}
            </Form.Item>
            <Pagination simple current={s.targetsPage} pageSize={20} total={s.targets?.total ?? 0} showSizeChanger={false}
              disabled={!writable || s.targetsLoading || s.createAttempted} onChange={p => void store.targets(p)} />
            <Form.Item label="申请理由" htmlFor="access-review-request-reason" className={styles.reason}
              extra="1–1000 字，首尾不能留空格；请写明业务需要，不填写凭据或敏感数据。">
              <Input.TextArea id="access-review-request-reason" value={s.requestReason} maxLength={1000} showCount rows={3}
                disabled={!writable || s.createAttempted} onChange={event => store.editRequest(event.target.value)} />
            </Form.Item>
            <p>本次不可变申请范围：{e.name} → {s.selectedTarget?.displayName ?? "未选择目标"} → <Tag>企业访问 read</Tag></p>
            <Space wrap>
              <Button htmlType="submit" type="primary" loading={s.saving === "create"}
                disabled={!writable || !targetCurrent || s.createConflict || s.targetsLoading || !!s.targetsError || !store.canSubmitReason(s.requestReason)}>{s.createAttempted ? "重试原申请提交" : "明确提交申请"}</Button>
              {s.createAttempted && <Button disabled={!writable || s.createConflict && !s.createLatestReady} onClick={store.newRequestAction}>已核对列表，开始新申请操作</Button>}
            </Space>
            {s.createAttempted && <p className="admin-help">原提交内容与幂等键已固定。重试不创建新操作；请先刷新申请列表核对，再明确开始新操作以修改输入。</p>}
          </Form>
        </section>}
        <section className={`admin-table-panel ${styles.panel}`} aria-label="服务端已保存申请">
          <div className={styles.heading}><h2>3. 服务端已保存申请</h2><Button onClick={() => void store.requests()} loading={s.requestsLoading} disabled={busy}>刷新申请列表</Button></div>
          <ErrorNotice message={s.requestsError} />
          <div className={styles.desktop}><Table<AccessRequest> rowKey="id" size="small" dataSource={s.requests?.items ?? []} loading={s.requestsLoading}
            scroll={{ x: 760 }} className={styles.table} locale={{ emptyText: <Empty description={s.requestsError ? "申请列表读取失败，请刷新" : s.requestsLoading ? "正在读取申请" : "当前企业暂无已保存申请"} /> }}
            pagination={{ current: s.requestsPage, pageSize: 20, total: s.requests?.total ?? 0, showSizeChanger: false,
              disabled: busy, onChange: p => void store.requests(p), showTotal: total => `当前企业共 ${total} 份申请` }} columns={[
              { title: "申请 / 时间", key: "id", width: 220, render: (_, r) => <>{wrap(r.id)}<div>{time(r.createdAt)}</div></> },
              { title: "申请人 → 目标", key: "people", width: 220, render: (_, r) => <>{person(r.applicant)}<span aria-hidden="true"> ↓ </span>{person(r.target)}</> },
              { title: "结果 / 有效期", key: "state", width: 220, render: (_, r) => <><Tag>{labels[r.state]}</Tag><div>{time(r.expiresAt)}</div>{r.state === "pending" && now >= Date.parse(r.expiresAt) && <Tag color="orange">已过期</Tag>}</> },
              { title: "详情", key: "detail", width: 100, render: (_, r) => <Button disabled={busy} data-review-request={r.id} aria-label={`查看申请 ${r.id}`} onClick={() => void store.detail(r.id)}>查看详情</Button> },
            ]} /></div>
          <div className={styles.mobile}>
            {s.requestsLoading ? <div role="status"><Spin size="small" /> 正在读取申请…</div>
              : !s.requests?.items.length ? <Empty description={s.requestsError ? "申请列表读取失败，请刷新" : "当前企业暂无已保存申请"} />
              : <ul className={styles.mobileRequests} aria-label="申请列表">{s.requests.items.map(r => <li key={r.id} className={styles.mobileRequest}>
                <strong className={styles.wrap}>{r.id}</strong><Tag>{labels[r.state]}</Tag>
                <Descriptions size="small" column={1} items={[
                  { key: "applicant", label: "申请人", children: person(r.applicant) }, { key: "target", label: "目标", children: person(r.target) },
                  { key: "mode", label: "范围", children: "企业访问 read" }, { key: "created", label: "申请时间", children: time(r.createdAt) },
                  { key: "expires", label: "有效期截止", children: time(r.expiresAt) },
                ]} />
                {r.state === "pending" && now >= Date.parse(r.expiresAt) && <Tag color="orange">已过期</Tag>}
                <Button disabled={busy} data-review-request={r.id} aria-label={`查看申请 ${r.id}`} onClick={() => void store.detail(r.id)}>查看详情</Button>
              </li>)}</ul>}
            <Pagination simple current={s.requestsPage} pageSize={20} total={s.requests?.total ?? 0} showSizeChanger={false}
              disabled={busy || s.requestsLoading} onChange={p => void store.requests(p)} />
          </div>
          <p className="admin-help">申请记录保存提交时的企业、人员、理由和 read 范围。当前原授权与会话可能变化，列表不提供当前访问是否有效的结论。</p>
        </section>
      </>}
    </>}
    <Modal open={!!s.detailId && !s.accessRejected} title="核对申请与独立复核" footer={null} width={880}
      keyboard={!busy} mask={{ closable: !busy }} closable={!busy} onCancel={store.closeDetail} focusable={{ focusTriggerAfterClose: true }} destroyOnHidden
      afterClose={() => {
        // A post-save list refresh replaces the original trigger DOM node. Restore its visible successor.
        const buttons = root.current?.querySelectorAll<HTMLButtonElement>("[data-review-request]");
        const button = buttons && [...buttons].find(b => b.dataset.reviewRequest === returnRequest.current && b.offsetParent !== null);
        button?.focus();
      }}
      className={styles.dialog}>
      <div className={styles.root}>
        <Space wrap><Button onClick={() => void store.detail()} loading={s.detailLoading} disabled={busy}>读取最新详情</Button>
          <Button onClick={store.closeDetail} disabled={busy}>关闭详情（Escape）</Button></Space>
        <ErrorNotice message={s.detailError} />
        {s.detailLoading && <div role="status"><Spin size="small" /> 正在读取并验证申请详情…</div>}
        {!s.detail && !s.detailLoading && <Empty description="未读取到有效详情，复核不可用。" />}
        {s.detail && <>
          <RequestDetails request={s.detail} enterpriseName={e?.name ?? "当前企业"} />
          {s.conflict && <Alert type="warning" showIcon title="记录已变化；原输入与原提交版本仍保留。"
            description={`最新记录 ${s.latestReady ? `v${s.detail.revision}` : "尚未读取"}，原提交版本 v${s.expectedRevision ?? "—"}。核对人员、范围、时间和结果后，明确开始新复核操作；系统不会自动改版本或重交。`} />}
          {denial && <Alert type="info" title={denial} showIcon />}
          <Form layout="vertical" onFinish={() => void store.decide()}>
            <Form.Item label="独立复核结论">
              <Radio.Group value={s.decision} disabled={!writable || !!denial || s.decisionAttempted || s.detailLoading}
                onChange={event => store.editDecision(s.decisionReason, event.target.value)} options={[{ value: "approve", label: "批准企业访问 read" }, { value: "return", label: "退回申请" }]} />
            </Form.Item>
            <Form.Item label="复核理由" htmlFor="access-review-decision-reason" extra="1–1000 字，独立核对申请人、目标、企业、read 范围与有效期。">
              <Input.TextArea id="access-review-decision-reason" maxLength={1000} showCount rows={3} value={s.decisionReason}
                disabled={!writable || !!denial || s.decisionAttempted || s.detailLoading} onChange={event => store.editDecision(event.target.value)} />
            </Form.Item>
            <Space wrap>
              <Button htmlType="submit" type="primary" loading={s.saving === "decision"}
                disabled={!writable || !!denial || s.conflict || s.detailLoading || !store.canSubmitReason(s.decisionReason)}>{s.decisionAttempted ? "重试原复核提交" : "明确提交复核结论"}</Button>
              {(s.decisionAttempted || s.conflict) && <Button disabled={!writable || !!denial || !s.latestReady || s.detailLoading}
                onClick={store.newDecisionAction}>已核对最新详情，开始新复核操作</Button>}
            </Space>
          </Form>
          <p className="admin-help">复核成功以服务端保存结果为准。批准仅涉及企业访问 read，不能获得操作员身份或任何新的功能、操作、导出、复核权限。</p>
        </>}
        {s.mutationError && <ErrorNotice message={s.mutationError} />}
        {s.receipt && <div role="status"><Alert type="success" showIcon title={s.receipt} /></div>}
      </div>
    </Modal>
  </div>;
}
function ErrorNotice({ message }: { message: string }) { return message ? <Alert type="error" role="alert" showIcon title={message} /> : null; }
export function RequestDetails({ request: r, enterpriseName }: { request: AccessRequest; enterpriseName: string }) {
  return <Descriptions column={1} bordered size="small" items={[
    { key: "id", label: "申请编号 / 版本", children: <>{wrap(r.id)} · v{r.revision}</> },
    { key: "enterprise", label: "申请企业", children: <>{enterpriseName}<div className={styles.identifier}>{r.enterpriseId}</div></> },
    { key: "workspace", label: "原 Workspace", children: wrap(r.workspaceId) },
    { key: "applicant", label: "申请人", children: person(r.applicant) }, { key: "target", label: "目标管理员", children: person(r.target) },
    { key: "mode", label: "不可变申请范围", children: "企业访问 read；功能、操作、导出、复核权限独立检查" },
    { key: "reason", label: "申请理由", children: <span className={styles.prose}>{r.reason}</span> },
    { key: "created", label: "申请时间", children: time(r.createdAt) }, { key: "expires", label: "申请有效期截止", children: time(r.expiresAt) },
    { key: "state", label: "服务端记录结果", children: labels[r.state] },
    ...(r.decision ? [
      { key: "reviewer", label: "独立复核人", children: person(r.decision.reviewer) },
      { key: "decision", label: "保存结论 / 时间", children: `${r.decision.decision === "approve" ? "批准 read" : "退回"} · ${time(r.decision.decidedAt)}` },
      { key: "decisionReason", label: "复核理由", children: <span className={styles.prose}>{r.decision.reason}</span> },
    ] : []),
  ]} />;
}
