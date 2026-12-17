"use client";
import { useBusinessText } from "../business-locale/context";
import { messages } from "./messages";
import { WorkspaceTabs, type PortalTab } from "../knowledge-portal/retained-tabs";
import { localizeMessage } from "../business-overview/ui-text";

import { useEffect, useLayoutEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { Alert, Button, Empty, Input, Modal, Select, Spin, Tag } from "antd";
import { PageHeading } from "@aij/ui";
import base from "../business-overview/business-overview.module.css";
import { formatTime, publicationStatus, requestStatus } from "./model";
import { createKnowledgeSharingController, type KnowledgeSharingController, type KnowledgeSharingState } from "./state";
import type { KnowledgeSharingProps, SharingLocation, SharingSourceMetadata } from "./types";
import styles from "./styles.module.css";

function Version({ source }: { source: SharingSourceMetadata }) {
  const t = useBusinessText(messages);
  return <dl className={styles.metadata}>
    <div><dt>{t("资料")}</dt><dd>{source.title} · {source.documentCode}</dd></div>
    <div><dt>{t("资料编号")}</dt><dd>{source.documentId}</dd></div>
    <div><dt>{t("准确版本")}</dt><dd>{t("V{value0} · 保存于 {value1}（北京时间）", { value0: source.sourceRevision, value1: formatTime(source.savedAt) })}</dd></div>
    <div><dt>{t("作者成员")}</dt><dd>{source.authorMemberId}</dd></div>
    <div><dt>{t("内容摘要值 SHA-256")}</dt><dd className={styles.digest}>{source.sourceDigest}</dd></div>
  </dl>;
}
function Locations({ locations }: { locations: SharingLocation[] }) {
  const t = useBusinessText(messages);
  return <ol className={styles.locations}>{locations.map(l => <li key={`${l.start}:${l.end}`}>
    <span>{t("原文位置 {value0}–{value1}（UTF-16，末位不含）", { value0: l.start, value1: l.end })}</span><p>{l.text}</p>
  </li>)}</ol>;
}
function Pagination({ page, total, disabled, onPage, label }: { page: number; total: number; disabled: boolean; onPage: (n: number) => void; label: string }) {
  const t = useBusinessText(messages);
  return <nav className={base.pagination} aria-label={label}>
    <Button disabled={disabled || page <= 1} onClick={() => onPage(page - 1)}>{t("上一页")}</Button>
    <span>{t("第 {value0} 页 / {value1} 页 · 共 {value2} 条", { value0: page, value1: Math.max(1, Math.ceil(total / 20)), value2: total })}</span>
    <Button disabled={disabled || page * 20 >= total} onClick={() => onPage(page + 1)}>{t("下一页")}</Button>
  </nav>;
}

export function KnowledgeSharingView({ props, state: s, controller: c }: {
  props: KnowledgeSharingProps; state: KnowledgeSharingState; controller: KnowledgeSharingController;
}) {
  const t = useBusinessText(messages);
  const p = props.permissions, busy = !!s.pending, writing = ["apply", "decision", "publish", "withdraw"].includes(s.pending ?? "");
  const unavailable = !props.api || s.denied || s.suspended, blocked = busy || unavailable;
  const apply = p.manage && p.operate, review = p.review && p.operate, publish = p.publish && p.operate && p.manage;
  const openedPublication = s.publication;
  const d = s.detail, selfReview = !!d && (d.authorMemberId === props.memberId || d.applicantMemberId === props.memberId);
  const currentPrivate = d && s.sources?.items.find(item => item.documentId === d.documentId);
  const root = useRef<HTMLElement>(null), trigger = useRef<HTMLElement | null>(null), requestControl = useRef<HTMLButtonElement>(null);
  const rememberFocus = () => { trigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null; };
  const restoreFocus = () => (trigger.current?.isConnected ? trigger.current : root.current)?.focus({ preventScroll: true });
  // A decision can remove its focused button. Keep keyboard focus inside the still-open dialog.
  useEffect(() => { if (s.requestId && d?.revision !== undefined && !busy) requestControl.current?.focus({ preventScroll: true }); }, [s.requestId, d?.revision, busy]);
  const tabs: PortalTab[] = [
      ...(p.query ? [{ id: "published", label: t("已发布资料"), view: <div className={styles.retrieval}>
        <section className={base.panel} aria-label={t("本企业已发布目录")}>
          <div className={base.detailHeading}><h2>{t("本企业已发布目录")}</h2><Button disabled={blocked} onClick={() => void c.loadPublished()}>{t("刷新发布状态")}</Button></div>
          <p className={base.hint}>{t("只列当前有效的发布版本。来源撤回、替换、停用或删除后，旧结果再次访问会被拒绝。")}</p>
          {s.published ? <>{s.published.items.length ? <ul className={base.records}>{s.published.items.map(item => <li key={item.id}><div>
            <strong>{item.source.title}</strong><small>{t("{value0} · 已发布 V{value1} · 发布修订 {value2}", { value0: item.source.documentCode, value1: item.sourceRevision, value2: item.revision })}</small>
            <small>{t("用途：{value0}", { value0: item.purpose })}</small><small>{t("发布成员：{value0} · {value1}", { value0: item.publishedByMemberId, value1: formatTime(item.publishedAt) })}</small>
          </div><Button disabled={blocked} onClick={() => { rememberFocus(); void c.openPublication(item); }}>{t("查看已发布资料详情")}</Button></li>)}</ul> : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t("当前没有可检索的发布版本，请等待审核与单独发布")} />}
            <Pagination label={t("发布目录分页")} page={s.published.page} total={s.published.total} disabled={blocked} onPage={n => void c.loadPublished(n)} /></>
            : !busy && <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t("刷新以读取当前发布目录")} />}
        </section>
        <section className={base.panel} aria-label={t("已发布知识词项检索")}>
          <h2>{t("词项检索与真实来源")}</h2>
          <p className={base.hint}>{t("按关键词查找已发布资料中的原文片段。")}</p>
          <form className={styles.form} onSubmit={event => { event.preventDefault(); void c.search(); }}>
            <label>{t("检索关键词")}<Input aria-label={t("检索关键词")} value={s.query} disabled={writing || unavailable}
              onChange={event => c.setQuery(event.target.value)} placeholder={t("例如：售后响应时限")} /></label>
            <Button htmlType="submit" disabled={writing || unavailable || !s.query.trim()}>{t("检索本企业已发布版本")}</Button>
          </form>
          {s.search?.result === "REFUSED" && <Alert type="info" showIcon title={t("没有足够词项依据")} description={t("请调整关键词或等待相关资料完成发布。本次没有生成模型答案。")} />}
          {s.search?.citations.map(item => <article className={styles.evidence} key={item.publicationId}>
            <h3>{item.title}</h3><p className={base.hint}>{t("{value0} · 已发布 V{value1} · 词项覆盖 {value2}%", { value0: item.documentCode, value1: item.sourceRevision, value2: Math.round(item.evidenceCoverage * 100) })}</p>
            <p>{item.excerpt}</p><Locations locations={item.locations} />
            <Button disabled={writing || unavailable} onClick={() => { rememberFocus(); void c.openSource(item); }}>{t("重新核验并查看准确来源")}</Button>
          </article>)}
        </section>
      </div> }] : []),
      ...(p.manage ? [{ id: "apply", label: t("提交共享申请"), view: <section className={base.panel} aria-label={t("本人服务器版本与共享用途")}>
        <div className={base.detailHeading}><h2>{t("从本人已保存版本申请")}</h2><Button disabled={blocked} onClick={() => void c.loadSources()}>{t("刷新本人服务器版本")}</Button></div>
        <p className={base.hint}>{t("仅限本企业。待审核、已退回和仅已批准的资料均不可检索；只有当前已发布版本可用。私有草稿的修改不会自动改写已发布内容。")}</p>
        <ol className={styles.steps} aria-label={t("共享流程")}>
      <li>{t("本人服务器版本")}</li><li>{t("提交共享申请")}</li><li>{t("独立成员审核")}</li><li>{t("单独发布后可检索")}</li>
    </ol>
        <p className={base.hint}>{t("这里仅列出服务器允许本人申请的已保存版本。先在原资料管理中保存私有草稿，再刷新选择。")}</p>
        {s.sources ? <>
          {s.sources.items.length ? <ul className={base.records}>{s.sources.items.map(item => <li key={item.documentId}>
            <div><strong>{item.title}</strong><small>{item.documentCode} · V{item.sourceRevision} · {formatTime(item.savedAt)}</small></div>
            <Button disabled={blocked || !apply} type={s.selected?.documentId === item.documentId ? "primary" : "default"}
              onClick={() => c.selectSource(item.documentId)}>{s.selected?.documentId === item.documentId ? t("已选择此版本") : t("选择此版本")}</Button>
          </li>)}</ul> : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t("没有可申请的本人已保存版本，请先保存有效资料")} />}
          <Pagination label={t("本人版本分页")} page={s.sources.page} total={s.sources.total} disabled={blocked} onPage={n => void c.loadSources(n)} />
        </> : !busy && <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t("刷新以读取本人可申请的服务器版本")} />}
        {s.selected && <aside className={styles.selected}><Version source={s.selected} /></aside>}
        <form className={styles.form} onSubmit={event => { event.preventDefault(); rememberFocus(); void c.apply(); }}>
          <label>{t("共享用途")}<Input.TextArea aria-label={t("共享用途")} value={s.purpose} rows={3} disabled={writing || unavailable || !apply}
            onChange={event => c.setPurpose(event.target.value)} placeholder={t("说明本企业成员需要使用这份资料的原因")} /></label>
          <p>{t("共享范围：")}<strong>{t("仅 {value0} 内具有知识查询权限的成员", { value0: props.enterprise?.name ?? "" })}</strong></p>
          <Button type="primary" htmlType="submit" disabled={blocked || !apply || !s.selected || !s.purpose.trim()}>{t("明确提交共享申请")}</Button>
        </form>
        {!apply && <p className={base.hint}>{t("提交申请需要企业操作和知识管理权限。")}</p>}
      </section> }] : []),
      ...(p.manage || review ? [{ id: "requests", label: t("申请与审核"), view: <section className={base.panel} aria-label={t("共享申请与审核队列")}>
        <div className={base.detailHeading}><h2>{t("共享申请")}</h2><div className={styles.actions}>
          <Select aria-label={t("申请队列")} value={s.queue} disabled={blocked} options={[
            ...(p.manage ? [{ value: "mine", label: t("本人申请") }] : []), ...(review ? [{ value: "review", label: t("待审核队列") }] : []),
          ]} onChange={value => void c.loadRequests(value, 1)} />
          <Button disabled={blocked} onClick={() => void c.loadRequests()}>{t("刷新申请列表")}</Button>
        </div></div>
        {!review && <p className={base.hint}>{t("待审核队列仅向具有本企业明确审核权限的成员开放。")}</p>}
        {s.requests ? <>
          {s.requests.items.length ? <ul className={base.records}>{s.requests.items.map(item => <li key={item.id}>
            <div><strong>{item.source.title}</strong><small>{t("V{value0} · 申请修订 {value1} · {value2}", { value0: item.sourceRevision, value1: item.revision, value2: formatTime(item.createdAt) })}</small>
              <small>{t(requestStatus[item.status])} · {t(publicationStatus(item.publication))}</small><small>{t("用途：{value0}", { value0: item.purpose })}</small></div>
            <Button disabled={writing || unavailable} onClick={() => { rememberFocus(); void c.openRequest(item.id); }}>{t("查看准确版本与进度")}</Button>
          </li>)}</ul> : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={s.queue === "review" ? t("当前没有待审核申请") : t("暂无本人申请，提交后可在这里恢复进度")} />}
          <Pagination label={t("申请分页")} page={s.requests.page} total={s.requests.total} disabled={blocked} onPage={n => void c.loadRequests(s.queue, n)} />
        </> : !busy && <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t("刷新申请列表以恢复服务器保存的进度")} />}
      </section> }] : []),
    ];
  const accessibleTabs = s.denied || s.suspended ? [] : tabs;
  const reviewTabs = accessibleTabs.filter(tab => tab.id !== "published");
  if (review) reviewTabs.reverse();
  return <section ref={root} tabIndex={-1} className={props.renderSections ? styles.workbench : `${base.workbench} ${styles.workbench}`} aria-label={t("企业知识共享审核与检索")} aria-busy={busy}>
    {!props.renderSections && <PageHeading className={base.heading} eyebrow={t("AI-iTrade / 企业知识")} title={t("企业知识共享")}
      description={t("{value0} · 审核准确版本，单独发布，再检索来源", { value0: props.enterprise?.name ?? t("未选择企业") })} />}
    {!props.api && <Alert type="warning" showIcon title={t("知识共享后台尚未连接")} description={t("当前操作已禁用；连接真实后台后才能提交、审核、发布与检索。")} />}
    {!p.operate && <Alert type="info" showIcon title={t("当前只读")} description={t("可按已有知识查询权限查看已发布目录与词项证据。提交与审核等操作还需对应的明确授权。")} />}
    {localizeMessage(t, s.error) && <div role="alert"><Alert type="error" showIcon title={localizeMessage(t, s.error)} /></div>}
    {localizeMessage(t, s.notice) && <p role="status" className={styles.notice}>{localizeMessage(t, s.notice)}</p>}
    {busy && <div role="status"><Spin size="small" />{t(" 正在核验企业、版本和发布状态…")}</div>}
    {s.suspended && <Button onClick={() => void c.resume()}>{t("重新加载当前企业资料")}</Button>}

    {props.renderSections ? props.renderSections({
      published: accessibleTabs.find(tab => tab.id === "published")?.view,
      review: <WorkspaceTabs preRender label={t("企业知识共享")} tabs={reviewTabs} />,
    }) : <WorkspaceTabs preRender label={t("企业知识共享")} tabs={accessibleTabs} />}
    {!props.renderSections && !p.query && !s.denied && !s.suspended && <Alert type="info" showIcon title={t("知识查询未授权")} />}


    <Modal title={t("共享申请 · 准确版本复核")} open={!!s.requestId && !s.denied && !s.suspended} width={880} keyboard={!writing} mask={{ closable: !writing }}
      closable={!writing} onCancel={c.closeRequest} afterClose={restoreFocus} destroyOnHidden footer={<div className={styles.actions}>
        <Button ref={requestControl} disabled={busy} onClick={() => void c.openRequest()}>{t("重新读取此申请与准确版本")}</Button><Button disabled={writing} onClick={c.closeRequest}>{t("关闭申请")}</Button>
      </div>}>
      {localizeMessage(t, s.error) && <div role="alert"><Alert type="error" showIcon title={localizeMessage(t, s.error)} /></div>}
      {localizeMessage(t, s.notice) && <p role="status">{localizeMessage(t, s.notice)}</p>}
      {busy && <div role="status"><Spin size="small" />{t(" 正在核验申请…")}</div>}
      {d ? <div className={styles.detail}>
        <div><Tag color={d.status === "approved" ? "green" : d.status === "returned" ? "orange" : "blue"}>{t(requestStatus[d.status])}</Tag><Tag>{t(publicationStatus(d.publication))}</Tag></div>
        <Version source={d.source} />
        <dl className={styles.metadata}><div><dt>{t("申请编号 / 修订")}</dt><dd>{d.id} / {d.revision}</dd></div>
          <div><dt>{t("共享用途")}</dt><dd>{d.purpose}</dd></div><div><dt>{t("共享范围")}</dt><dd>{t("仅 {value0} 内有知识查询权限的成员", { value0: props.enterprise?.name ?? "" })}</dd></div>
          <div><dt>{t("申请成员 / 时间")}</dt><dd>{d.applicantMemberId} / {formatTime(d.createdAt)}</dd></div>
        </dl>
        <aside className={styles.selected}><h3>{t("申请版本的原文摘录（前 240 字）")}</h3><p>{d.source.content.slice(0, 240)}</p></aside>
        <details open><summary>{t("准确申请版本完整原文")}</summary><pre className={styles.text}>{d.source.content}</pre></details>
        <p className={base.hint}>{t("{value0}申请与发布始终绑定上方 V{value1}，私有新草稿不会自动同步。", { value0: currentPrivate ? t("本页最近读取的本人私有版本为 V{value0}；", { value0: currentPrivate.sourceRevision }) : t("本人当前私有版本未在本页读取；"), value1: d.sourceRevision })}</p>
        {d.decision && <aside className={styles.selected}><h3>{t("审核记录")}</h3><p>{d.decision.decision === "approve" ? t("批准") : t("退回")} · {d.decision.reviewerMemberId} · {formatTime(d.decision.decidedAt)}</p><p>{t("理由：{value0}", { value0: d.decision.reason || t("未填写") })}</p></aside>}
        {d.status === "pending" && <section aria-label={t("独立成员审核")}><h3>{t("审核此准确版本")}</h3>
          {selfReview && <Alert type="warning" showIcon title={t("作者与申请者不能审核自己的申请")} description={t("需要同企业另一个具有明确审核权限的 ClientMember；后台仍会独立拒绝自审。")} />}
          <label className={styles.field}>{t("审核理由（退回时必填）")}<Input.TextArea aria-label={t("审核理由")} rows={3} value={s.reason}
            disabled={writing || unavailable || !review || selfReview} onChange={event => c.setReason(event.target.value)} /></label>
          <div className={styles.actions}><Button disabled={blocked || !review || selfReview} onClick={() => void c.decide("approve")}>{t("批准此版本（尚不发布）")}</Button>
            <Button disabled={blocked || !review || selfReview || !s.reason.trim()} onClick={() => void c.decide("return")}>{t("填写理由并退回")}</Button></div>
          {!review && <p className={base.hint}>{t("当前无本企业审核权限。")}</p>}
        </section>}
        {d.status === "approved" && !d.publication && <section aria-label={t("单独发布")}><h3>{t("批准后单独发布")}</h3>
          <p>{t("批准尚未让资料可检索。核对上方准确版本、用途及本企业范围后再发布。")}</p>
          <Button type="primary" disabled={blocked || !publish} onClick={() => void c.publish()}>{t("单独发布此已批准版本")}</Button>
          {!publish && <p className={base.hint}>{t("发布需要本企业明确发布、操作与原知识管理权限。")}</p>}
        </section>}
        {d.publication && <section aria-label={t("发布与撤回记录")}><h3>{t(publicationStatus(d.publication))}</h3>
          <p className={styles.identifier}>{t("发布编号：{value0} · 独立发布修订 {value1}", { value0: d.publication.id, value1: d.publication.revision })}</p>
          <p>{t("发布成员：{value0} · {value1}", { value0: d.publication.publishedByMemberId, value1: formatTime(d.publication.publishedAt) })}</p>
          {d.publication.status === "withdrawn" && <><p>{t("撤回成员：{value0} · {value1}", { value0: d.publication.withdrawnByMemberId ?? "", value1: formatTime(d.publication.withdrawnAt!) })}</p><p>{t("撤回理由：{value0}", { value0: d.publication.withdrawalReason ?? "" })}</p></>}
          {d.publication.status === "published" && d.publication.current && <>
            <label className={styles.field}>{t("撤回理由")}<Input.TextArea aria-label={t("撤回理由")} rows={2} value={s.withdrawalReason}
              disabled={writing || unavailable || !publish} onChange={event => c.setWithdrawalReason(event.target.value)} /></label>
            <Button danger disabled={blocked || !publish || !s.withdrawalReason.trim()} onClick={() => void c.withdraw()}>{t("撤回当前发布版本")}</Button>
          </>}
        </section>}
        {d.status === "returned" && <p className={base.hint}>{t("此申请已退回。按理由修订并保存私有资料后，从本人服务器版本重新申请。")}</p>}
      </div> : !busy && <p>{t("旧详情已收起。输入已保留，请重新读取准确版本。")}</p>}
    </Modal>

    <Modal title={t("重新核验的已发布来源")} open={!!(s.citation || s.publication) && !s.denied && !s.suspended} width={880} onCancel={c.closeSource} afterClose={restoreFocus} destroyOnHidden footer={<div className={styles.actions}>
      {s.source && openedPublication && props.onAskPublication && <Button type="primary" disabled={busy} onClick={() => {
        props.onAskPublication?.(openedPublication);
        c.closeSource();
      }}>{t("就此资料提问")}</Button>}
      <Button disabled={busy} onClick={() => { if (s.publication) void c.openPublication(s.publication); else if (s.citation) void c.openSource(s.citation); }}>{t("再次核验发布状态")}</Button>
      <Button onClick={c.closeSource}>{t("关闭来源")}</Button>
    </div>}>
      {localizeMessage(t, s.error) && <Alert type="error" showIcon title={localizeMessage(t, s.error)} />}
      {busy && <div role="status"><Spin size="small" />{t(" 正在重新核验来源…")}</div>}
      {s.source && <><Version source={s.source} /><p className={styles.identifier}>{t("发布编号：{value0} · 申请编号：{value1}", { value0: s.source.publicationId, value1: s.source.requestId })}</p>
        <p className={base.hint}>{t("这是本次读取时有效的准确发布版本。撤回或替换后再次访问会被拒绝，窗口失焦后会收起旧来源。")}</p>
        {s.citation && <><h3>{t("真实词项位置")}</h3><Locations locations={s.source.locations} /></>}<h3>{t("准确版本原文")}</h3><pre className={styles.text}>{s.source.content}</pre></>}
    </Modal>
  </section>;
}

function Connected({ props }: { props: KnowledgeSharingProps }) {
  const enterpriseId = props.enterprise!.id;
  const { view, operate, manage, query, review, publish } = props.permissions;
  const preferReview = !!props.renderSections;
  // API replacement creates fresh state during render, before old private content can paint.
  const controller = useMemo(() => createKnowledgeSharingController({ api: props.api, enterpriseId,
    memberId: props.memberId, preferReview, permissions: { view, operate, manage, query, review, publish } }),
  [props.api, enterpriseId, props.memberId, view, operate, manage, query, review, publish, preferReview]);
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  useLayoutEffect(() => { void controller.start(); return () => controller.dispose(); }, [controller]);
  useEffect(() => {
    const clear = () => controller.clearPrivate();
    const visibility = () => { if (document.visibilityState !== "visible") clear(); };
    window.addEventListener("blur", clear); window.addEventListener("pagehide", clear); document.addEventListener("visibilitychange", visibility);
    return () => { window.removeEventListener("blur", clear); window.removeEventListener("pagehide", clear); document.removeEventListener("visibilitychange", visibility); };
  }, [controller]);
  return <KnowledgeSharingView props={props} state={state} controller={controller} />;
}

/** Mount inside the original trusted enterprise host. No role inference or public route. */
export function KnowledgeSharingPanel(props: KnowledgeSharingProps) {
  const t = useBusinessText(messages);
  if (!props.enterprise) return <Empty description={t("请先选择已授权企业")} />;
  if (!props.memberId || !props.permissions.view) return <Alert type="warning" showIcon title={t("当前没有企业知识共享访问权限")} />;
  const key = JSON.stringify([props.sessionKey, props.memberId, props.enterprise.id, props.enterprise.name, props.enterprise.synthetic,
    props.permissions.view, props.permissions.operate, props.permissions.manage, props.permissions.query, props.permissions.review, props.permissions.publish]);
  return <Connected key={key} props={props} />;
}
