"use client";

import { useEffect, useMemo, useSyncExternalStore } from "react";
import { PrivateCampaignTemplate } from "../campaign-workbench/campaign-workbench";
import type { CampaignReviewApi } from "./campaign-review-api";
import { createCampaignReviewController, type CampaignReviewController, type CampaignReviewState, type ReviewPermissions } from "./campaign-review-state";
import styles from "./campaign-review.module.css";

export type CampaignReviewProps = {
  enterprise: { id: string; name: string; synthetic: boolean } | null;
  sessionKey: string; memberId: string; permissions: ReviewPermissions; api: CampaignReviewApi;
  initialCampaignId?: string;
};
const labels = { pending: "待审核", approved: "已通过", returned: "已退回" };

export function CampaignReviewView({ props, state: s, controller: c }: { props: CampaignReviewProps; state: CampaignReviewState; controller: CampaignReviewController }) {
  const visible = props.permissions.view && !s.denied && !!props.enterprise;
  const busy = !!s.pending, a = visible ? s.selected : null;
  const selfReview = !!a && (a.createdByMemberId === props.memberId || a.submittedByMemberId === props.memberId);
  const canDecide = visible && !selfReview && props.permissions.operate && props.permissions.review && a?.current && a.status === "pending" && !s.conflict && !busy;
  return <section className={styles.panel} aria-label="活动版本独立审核" aria-busy={busy}>
    <header><p className={styles.eyebrow}>AI 数字营销 / 版本审核</p><h2>活动版本独立审核</h2>
      <p>{props.enterprise?.name ?? "未选择企业"} · {props.enterprise?.synthetic ? "合成数据" : "业务数据"}</p>
      <p>审核仅针对准确版本。创建者与提交者不可自审，活动草稿状态保持不变。</p></header>
    {s.error && <p role="alert" className={styles.error}>{s.error}</p>}
    {s.notice && visible && <p role="status">{s.notice}</p>}
    {!visible ? <><p role="status">请选择有权查看的企业，并在宿主完成会话与权限验证。</p>
      {s.denied && props.enterprise && props.permissions.view && <button type="button" disabled={busy} onClick={() => void c.retryScope()}>重新核验并载入审核列表</button>}
    </> : <>
      {s.uncertain && <p role="status">请求结果尚未确认，原输入已冻结，请使用原请求重试。</p>}
      {!props.permissions.operate && <p>当前只读，可查看授权范围内的审核与历史决定。</p>}
      {!props.permissions.review && <p>当前账号没有独立审核权限；操作权限不会自动授予审核权限。</p>}
      <section className={styles.flowGuide} aria-label="活动审批流程">
        <h3>提交给谁？如何进入发布？</h3>
        <p>提交后进入<strong>{props.enterprise?.name}的营销审核队列</strong>，由本企业有活动审核权限、且不是创建者或提交者的有效成员处理。当前采用权限审核队列，未指定某一位审批人；请联系企业审核负责人到“业务审核中心”处理。</p>
        <ol className={styles.flowNodes}>
          <li><strong>1 保存活动</strong><span>确认本次标题、正文和文案版本</span></li>
          <li aria-current={a?.status === "pending" ? "step" : undefined}><strong>2 提交审核</strong><span>{a?.status === "pending" ? "当前：等待独立审核" : "申请进入本企业审核队列"}</span></li>
          <li aria-current={a?.status === "returned" ? "step" : undefined}><strong>3 独立审核</strong><span>{a?.status === "returned" ? "当前：已退回，请修改并重新提交" : "通过，或填写意见退回修改"}</span></li>
          <li aria-current={a?.status === "approved" && a.current ? "step" : undefined}><strong>4 批准后发布</strong><span>{a?.status === "approved" && a.current ? "当前：已批准，可到“发布活动”操作" : "申请人手动发布准确批准版本"}</span></li>
        </ol>
        <p className={styles.flowFootnote}>退回 → 编辑活动并保存新版本 → 重新提交。批准只代表审核通过，不会自动发布或发送给客户；修改内容后需重新审核。</p>
      </section>
      <div className={styles.layout}>
        <aside className={styles.card} aria-label="授权范围内的审核申请">
          <div className={styles.row}><h3>审核申请</h3><button type="button" disabled={busy} onClick={() => void c.list()}>刷新列表</button></div>
          {!s.loaded && <p role="status">{busy ? "正在读取审核申请…" : "尚未载入，请刷新列表。"}</p>}
          {s.loaded && !s.page.items.length && <p>当前授权范围内暂无审核申请。</p>}
          <ul className={styles.list}>{s.page.items.map(item => <li key={item.id}><button type="button" disabled={busy || s.uncertain}
            aria-pressed={a?.id === item.id} onClick={() => void c.open(item.campaignId, item.id)}>
            <strong>{item.template.heading}</strong><span>v{item.campaignRevision} · {labels[item.status]}{item.current ? "" : " · 历史版本，不可用于发布"}</span>
          </button></li>)}</ul>
          <div className={styles.row}><button type="button" disabled={busy || s.page.page <= 1} onClick={() => void c.list(s.page.page - 1)}>上一页</button>
            <span>第 {s.page.page} 页 · {s.page.total} 条</span><button type="button" disabled={busy || s.page.page * 20 >= s.page.total} onClick={() => void c.list(s.page.page + 1)}>下一页</button></div>
        </aside>
        <div className={styles.main}>
          <section className={styles.card} aria-label="提交准确活动版本">
            <h3>提交版本审核</h3><form onSubmit={e => { e.preventDefault(); void c.loadDraft(); }}>
              <label className={styles.field}>活动编号<input value={s.campaignId} maxLength={128} required pattern={"[A-Za-z0-9_\\-]{1,128}"}
                disabled={busy || s.uncertain} onChange={e => c.editCampaignId(e.currentTarget.value)} /></label>
              <button type="submit" disabled={busy || s.uncertain || !s.campaignId}>读取已保存草稿</button>
            </form>
            {s.draft && <><p>已读取草稿 v{s.draft.campaign.revision}；提交时会重新核验当前源版本。</p>
              <PrivateCampaignTemplate template={s.draft.template} synthetic={s.draft.campaign.synthetic} /></>}
            <button type="button" className={styles.primary} disabled={!props.permissions.operate || busy || s.conflict || (!s.draft && !s.uncertain) || (s.uncertain && !!a)}
              onClick={() => void c.submit()}>{s.pending === "submit" ? "正在提交…" : s.uncertain && !a ? "使用原请求重试提交" : "提交当前草稿版本"}</button>
            {(!s.draft || s.conflict || !props.permissions.operate) && <p role="status">{!props.permissions.operate ? "当前账号没有提交权限。" : s.conflict ? "草稿版本已变化，请重读后再提交。" : "请先读取一份已保存活动草稿；可从“编辑活动”选中后带入。"}</p>}
          </section>
          <section className={styles.card} aria-label="版本审核决定">
            <div className={styles.row}><h3>版本与审核决定</h3><button type="button" disabled={!a || busy || s.uncertain}
              onClick={() => a && void c.open(a.campaignId, a.id)}>重读审核（保留意见）</button></div>
            {!a && <p>从授权申请列表打开一个版本，核对快照后审核。</p>}
            {a && <><p role="status">{labels[a.status]} · 活动 v{a.campaignRevision}{a.current ? " · 当前来源有效" : " · 版本或来源已变化，旧批准不可发布"}</p>
              <dl className={styles.metadata}><div><dt>活动 / 申请</dt><dd>{a.campaignId} / {a.id}</dd></div>
                <div><dt>源任务版本 / 结果版本</dt><dd>{a.sourceTaskRevision} / {a.resultRevision}</dd></div>
                <div><dt>模板 SHA-256</dt><dd>{a.templateHash}</dd></div>
                <div><dt>创建者 / 提交者</dt><dd>{a.createdByMemberId} / {a.submittedByMemberId}</dd></div></dl>
              <PrivateCampaignTemplate template={a.template} synthetic={a.synthetic} />
              {a.decision && <blockquote><p>{a.decision.reason}</p><footer>{a.decision.reviewerMemberId} · {a.decision.decidedAt}</footer></blockquote>}
              {selfReview && <p role="status">你是此活动的创建者或本次申请的提交者，请由另一位有权企业审核者复核。</p>}
              <form onSubmit={e => { e.preventDefault(); if (canDecide) void c.decide(); }}>
                <fieldset disabled={!canDecide || s.uncertain}><legend>独立审核决定</legend>
                  <label><input type="radio" name="campaign-review-decision" checked={s.decision === "approved"} onChange={() => c.chooseDecision("approved")} />通过</label>
                  <label><input type="radio" name="campaign-review-decision" checked={s.decision === "returned"} onChange={() => c.chooseDecision("returned")} />退回</label>
                  <label className={styles.field}>审核意见<textarea value={s.reason} rows={4} maxLength={2000} required onChange={e => c.editReason(e.currentTarget.value)} /></label>
                </fieldset>
                <button type="submit" className={styles.primary} disabled={!canDecide || !s.reason.trim()}>
                  {s.pending === "decide" ? "正在保存决定…" : s.uncertain ? "使用原请求重试决定" : "保存审核决定"}</button>
                {canDecide && !s.reason.trim() && <p role="status">请选择通过或退回，并填写审核意见后保存决定。</p>}
              </form>
            </>}
          </section>
        </div>
      </div>
    </>}
  </section>;
}

function CampaignReviewSession(props: CampaignReviewProps & { enterprise: NonNullable<CampaignReviewProps["enterprise"]> }) {
  // New host API or permissions create a fresh store during render; old results never paint once.
  const { view, operate, review } = props.permissions;
  const controller = useMemo(() => createCampaignReviewController({ api: props.api, enterpriseId: props.enterprise.id, permissions: { view, operate, review } }),
    [props.api, props.enterprise.id, view, operate, review]);
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  useEffect(() => {
    let active = true;
    void controller.start().then(() => {
      if (active && props.initialCampaignId) { controller.editCampaignId(props.initialCampaignId); void controller.loadDraft(); }
    });
    return () => { active = false; controller.dispose(); };
  }, [controller, props.initialCampaignId]);
  return <CampaignReviewView props={props} state={state} controller={controller} />;
}

export function CampaignReviewPanel(props: CampaignReviewProps) {
  if (!props.enterprise || !props.permissions.view) return <section className={styles.panel}><h2>活动版本独立审核</h2><p>请选择有权查看的企业。</p></section>;
  return <CampaignReviewSession key={JSON.stringify([props.sessionKey, props.memberId, props.enterprise.id, props.enterprise.synthetic])} {...props} enterprise={props.enterprise} />;
}
