"use client";
import { useBusinessText } from "../business-locale/context";
import { messages } from "./messages";
import { localizeMessage } from "../business-overview/ui-text";

import { useEffect, useLayoutEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { PrivateCampaignTemplate } from "../campaign-workbench/campaign-workbench";
import { formatTime, publicationStatus } from "../knowledge-sharing/model";
import base from "../business-overview/business-overview.module.css";
import { decisionBlock, kindLabels, labels, rowKey, rowTitle } from "./model";
import { createBusinessReviewController, type BusinessReviewController, type BusinessReviewState } from "./state";
import type { BusinessReviewCenterProps, ReviewDetail, ReviewKind } from "./types";
import styles from "./styles.module.css";

function Snapshot({ detail: d }: { detail: ReviewDetail }) {
  const t = useBusinessText(messages);
  if (d.kind === "marketing") {
    const v = d.value;
    return <>
      <dl className={styles.metadata}>
        <div><dt>{t("活动编号 / 准确版本")}</dt><dd>{v.campaignId} / V{v.campaignRevision}</dd></div>
        <div><dt>{t("源任务编号 / 输入版本")}</dt><dd>{v.taskId} / V{v.sourceTaskRevision}</dd></div>
        <div><dt>{t("源生成编号 / 结果版本")}</dt><dd>{v.generationId} / V{v.resultRevision}</dd></div>
        <div><dt>{t("模板 SHA-256")}</dt><dd>{v.templateHash}</dd></div>
        <div><dt>{t("创建者 / 提交者")}</dt><dd>{v.createdByMemberId} / {v.submittedByMemberId}</dd></div>
        <div><dt>{t("申请时间")}</dt><dd>{t("{value0}（北京时间）", { value0: formatTime(v.submittedAt) })}</dd></div>
        <div><dt>{t("原接口来源状态")}</dt><dd>{v.current ? t("当前版本与来源有效") : t("版本或来源已变化，旧决定不可用于发布")}</dd></div>
      </dl>
      <PrivateCampaignTemplate template={v.template} synthetic={v.synthetic} />
    </>;
  }
  const v = d.value, s = v.source;
  return <>
    <dl className={styles.metadata}>
      <div><dt>{t("资料名称 / 编码")}</dt><dd>{s.title} / {s.documentCode}</dd></div>
      <div><dt>{t("资料编号 / 准确保存版本")}</dt><dd>{s.documentId} / V{s.sourceRevision}</dd></div>
      <div><dt>{t("保存时间")}</dt><dd>{t("{value0}（北京时间）", { value0: formatTime(s.savedAt) })}</dd></div>
      <div><dt>{t("原文 SHA-256")}</dt><dd>{s.sourceDigest}</dd></div>
      <div><dt>{t("资料作者 / 申请人")}</dt><dd>{v.authorMemberId} / {v.applicantMemberId}</dd></div>
      <div><dt>{t("申请时间 / 申请修订")}</dt><dd>{t("{value0}（北京时间） / {value1}", { value0: formatTime(v.createdAt), value1: v.revision })}</dd></div>
      <div><dt>{t("共享用途 / 范围")}</dt><dd>{t("{value0} / 仅本企业", { value0: v.purpose })}</dd></div>
      <div><dt>{t("原业务发布记录")}</dt><dd>{publicationStatus(v.publication)}</dd></div>
    </dl>
    <p className={base.hint}>{t("当前内容来自本申请绑定的准确保存版本。后续私有草稿不会替换本次审核原文；来源是否仍可访问由原接口核验。")}</p>
    <h3>{t("准确版本原文")}</h3><pre className={styles.content}>{s.content}</pre>
  </>;
}

export function BusinessReviewView({ props, state: s, controller: c }: {
  props: BusinessReviewCenterProps; state: BusinessReviewState; controller: BusinessReviewController;
}) {
  const t = useBusinessText(messages);
  const capability = props.capabilities?.[s.kind], busy = !!s.pending;
  const visible = !!props.identity && !!props.enterprise && !!props.api && capability?.read === true && !s.denied && !s.suspended;
  const detail = visible ? s.detail : null, page = visible ? s.pages[s.kind] : null;
  const block = decisionBlock(detail, capability, props.identity?.memberId ?? "");
  const canDecide = visible && !block && !busy && !s.conflict && !s.received;
  const reasonLimit = s.kind === "marketing" ? 2000 : 1000;
  const detailHeading = useRef<HTMLHeadingElement>(null);
  const errorMessage = useRef<HTMLParagraphElement>(null);
  const detailKey = detail ? `${rowKey(detail)}:${detail.value.status}` : "";
  useEffect(() => { if (detailKey) detailHeading.current?.focus(); }, [detailKey]);
  useEffect(() => { if (s.error) errorMessage.current?.focus(); }, [s.error]);
  return <section className={`${base.workbench} ${styles.center}`} aria-label={t("业务审核中心")} aria-busy={busy}>
    <header className={base.heading}><div><p>{t("AI-iTrade / 业务审核")}</p><h1>{t("业务审核中心")}</h1>
      <p>{t("{value0} · 核对准确版本，再保存审核决定", { value0: props.enterprise?.name ?? t("未选择企业") })}</p></div></header>
    <p className={base.hint}>{t("待审核是申请的业务状态。列表读取与审核决定分别授权；审核通过后，由原业务单独处理发布。")}</p>
    {props.enterprise?.synthetic && <p className={base.synthetic}>{t("当前企业为合成测试数据。")}</p>}
    <nav className={styles.types} aria-label={t("审核类型")}>
      {(["marketing", "knowledge"] as ReviewKind[]).map(kind => <button key={kind} type="button" aria-pressed={s.kind === kind}
        disabled={busy || s.uncertain || s.denied || s.suspended} onClick={() => void c.selectKind(kind)}>{t(kindLabels[kind])}</button>)}
    </nav>
    {localizeMessage(t, s.error) && <p ref={errorMessage} tabIndex={-1} className={styles.error} role="alert">{localizeMessage(t, s.error)}</p>}
    {localizeMessage(t, s.notice) && !s.denied && <p className={styles.notice} role="status">{localizeMessage(t, s.notice)}</p>}
    {!visible ? <div className={base.panel} role="status">
      {!props.identity || !props.enterprise ? t("请在宿主登录并选择当前已授权企业。") : !props.api ? t("原业务接口尚未连接，操作已禁用。")
        : s.denied ? t("私有内容已清除，请在宿主重新核验身份与企业权限。")
          : s.suspended ? t("私有内容已收起，请重新载入并核验当前企业。") : t("缺少此类型在当前企业的明确列表读取能力。")}
      {s.suspended && !s.denied && <button type="button" onClick={() => void c.resume()}>{t("重新核验并载入")}</button>}
    </div> : <>
      {block && <p className={base.hint} role="status">{t(block)}</p>}
      {s.uncertain && <p className={styles.notice} role="status">{s.received ? t("原接口已返回决定，等待重读原记录确认。") : t("请求结果尚未确认，原意见与请求已冻结。请重读原记录，或明确使用原请求重试。")}</p>}
      <div className={styles.layout}>
        <section className={base.panel} aria-label={t("{value0}列表", { value0: t(kindLabels[s.kind]) })}>
          <div className={base.detailHeading}><h2>{t(kindLabels[s.kind])}</h2>
            <button type="button" disabled={busy || s.uncertain} onClick={() => void c.load()}>{t("刷新列表")}</button></div>
          <p className={base.hint}>{t("仅列出原接口授权范围内的申请；每种业务独立分页与计数。")}</p>
          {s.pending === "list" && <p role="status">{t("正在读取原业务审核列表…")}</p>}
          {!page && s.pending !== "list" && <p>{t("列表尚未载入，请刷新重试。")}</p>}
          {page && page.items.length === 0 && <p role="status">{t("当前页暂无授权审核申请。")}</p>}
          <ul className={styles.records}>{page?.items.map(row => <li key={rowKey(row)}>
            <button type="button" disabled={busy || s.uncertain} aria-pressed={!!detail && rowKey(detail) === rowKey(row)} onClick={() => void c.open(row)}>
              <strong>{rowTitle(row)}</strong><span>{t(labels[row.value.status])} · {row.kind === "marketing" ? t("活动 V{value0}", { value0: row.value.campaignRevision }) : t("资料 V{value0}", { value0: row.value.sourceRevision })}</span>
              <small>{row.value.id}</small>
            </button>
          </li>)}</ul>
          {page && <nav className={base.pagination} aria-label={t("{value0}分页", { value0: t(kindLabels[s.kind]) })}>
            <button type="button" disabled={busy || s.uncertain || page.page <= 1} onClick={() => void c.load(page.page - 1)}>{t("上一页")}</button>
            <span>{t("第 {value0} 页 · 原接口共 {value1} 条", { value0: page.page, value1: page.total })}</span>
            <button type="button" disabled={busy || s.uncertain || page.page * page.pageSize >= page.total} onClick={() => void c.load(page.page + 1)}>{t("下一页")}</button>
          </nav>}
        </section>
        <section className={base.panel} aria-label={t("原申请详情与审核决定")}>
          <div className={base.detailHeading}><h2 ref={detailHeading} tabIndex={-1}>{t("申请详情与决定")}</h2>
            <button type="button" disabled={busy || !s.reference} onClick={() => void c.open()}>{t("重读原记录（保留意见）")}</button></div>
          {s.pending === "detail" && <p role="status">{t("正在核验原来源与准确版本…")}</p>}
          {!detail && s.pending !== "detail" && <p>{t("从列表打开申请，或重读已选择的原记录。")}</p>}
          {detail && <>
            <p className={styles.status}>{t("{value0} · 申请 {value1}", { value0: t(labels[detail.value.status]), value1: detail.value.id })}</p>
            <Snapshot detail={detail} />
            {detail.value.decision && <blockquote className={styles.decision}><h3>{t("原审核决定")}</h3>
              <p>{t(labels[detail.value.status])} · {detail.value.decision.reason}</p>
              <footer>{t("{value0} · {value1}（北京时间）", { value0: detail.value.decision.reviewerMemberId, value1: formatTime(detail.value.decision.decidedAt) })}</footer>
            </blockquote>}
          </>}
          {s.reference && <form onSubmit={event => { event.preventDefault(); if (canDecide) void c.decide(); }}>
            <fieldset disabled={!canDecide || s.uncertain} className={styles.fields}>
              <legend>{t("独立审核意见")}</legend>
              <div className={styles.choices}>
                <label><input type="radio" name="business-review-decision" value="approved" checked={s.decision === "approved"} onChange={() => c.chooseDecision("approved")} />{t("通过")}</label>
                <label><input type="radio" name="business-review-decision" value="returned" checked={s.decision === "returned"} onChange={() => c.chooseDecision("returned")} />{t("退回")}</label>
              </div>
              <label className={styles.field}>{t("审核意见（必填，最多 {value0} 字）", { value0: reasonLimit })}<textarea aria-label={t("审核意见")} rows={4} maxLength={reasonLimit} value={s.reason} required onChange={e => c.editReason(e.currentTarget.value)} />
              </label>
            </fieldset>
            <button type="submit" className={styles.primary} disabled={!canDecide || !s.reason.trim() || s.reason.trim().length > reasonLimit}>
              {s.pending === "decision" ? t("正在保存并重读…") : s.uncertain ? t("使用原请求重试决定") : t("保存审核决定并重读")}</button>
            {s.conflict && <p className={base.hint}>{t("审核意见已保留；请先重读原记录，核对最新状态后再操作。")}</p>}
          </form>}
        </section>
      </div>
    </>}
  </section>;
}

function Connected(props: BusinessReviewCenterProps & {
  identity: NonNullable<BusinessReviewCenterProps["identity"]>; enterprise: NonNullable<BusinessReviewCenterProps["enterprise"]>;
  capabilities: NonNullable<BusinessReviewCenterProps["capabilities"]>; api: NonNullable<BusinessReviewCenterProps["api"]>;
}) {
  const { api, identity, enterprise, capabilities } = props;
  const { projectId, memberId, sessionKey } = identity;
  const { read: mr, operate: mo, review: mv } = capabilities.marketing;
  const { read: kr, operate: ko, review: kv } = capabilities.knowledge;
  const c = useMemo(() => createBusinessReviewController({ api, identity: { projectId, memberId, sessionKey }, enterpriseId: enterprise.id,
    capabilities: { marketing: { read: mr, operate: mo, review: mv }, knowledge: { read: kr, operate: ko, review: kv } } }),
  [api, projectId, memberId, sessionKey, enterprise.id, mr, mo, mv, kr, ko, kv]);
  const state = useSyncExternalStore(c.subscribe, c.getSnapshot, c.getSnapshot);
  useLayoutEffect(() => { void c.start(); return () => c.dispose(); }, [c]);
  return <BusinessReviewView props={props} state={state} controller={c} />;
}

/** Original host supplies live ClientMember identity and grants. No global shell, route or navigation here. */
export function BusinessReviewCenter(props: BusinessReviewCenterProps) {
  const t = useBusinessText(messages);
  if (!props.identity?.projectId || !props.identity.memberId || !props.identity.sessionKey || !props.enterprise
    || !props.capabilities?.marketing || !props.capabilities.knowledge || !props.api) {
    return <section className={base.workbench} aria-label={t("业务审核中心")}><h1>{t("业务审核中心")}</h1><p role="status">{t("请在宿主验证当前身份、已授权企业与明确审核能力，并连接原业务接口。")}</p></section>;
  }
  const key = JSON.stringify([props.identity.projectId, props.identity.memberId, props.identity.sessionKey,
    props.enterprise.id, props.enterprise.name, props.enterprise.synthetic, props.capabilities]);
  return <Connected key={key} {...props} identity={props.identity} enterprise={props.enterprise} capabilities={props.capabilities} api={props.api} />;
}
