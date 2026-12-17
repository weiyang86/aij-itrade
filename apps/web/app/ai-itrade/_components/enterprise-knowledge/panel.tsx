"use client";
import { useBusinessText } from "../business-locale/context";
import { messages } from "./messages";
import { localizeMessage } from "../business-overview/ui-text";

import { RetainedTabs } from "../knowledge-portal/retained-tabs";
import { AiProgress } from "../ai-progress/ai-progress";

import { useEffect, useLayoutEffect, useState, useSyncExternalStore } from "react";
import { Alert, Button, Empty, Input, Modal, Select, Spin } from "antd";
import { PageHeading } from "@aij/ui";
import { knowledgeQuestionDisplay } from "../../../components/client-knowledge-questions";
import { KnowledgeCitationDetails } from "../business-locale/citation";
import base from "../business-overview/business-overview.module.css";
import { formatTime, questionStatus } from "./model";
import { createEnterpriseKnowledgeController, type EnterpriseKnowledgeController, type EnterpriseKnowledgeState } from "./state";
import type { EnterpriseKnowledgeProps, KnowledgeEvidence } from "./types";
import styles from "./styles.module.css";
import { KnowledgeDocumentHistory } from "./document-history";

function Locations({ evidence }: { evidence: Pick<KnowledgeEvidence, "locations"> }) {
  const t = useBusinessText(messages);
  return <ol className={styles.locations}>{evidence.locations.map(location => <li key={`${location.start}:${location.end}`}>
    <span>{t("文本位置 {value0}–{value1}（UTF-16，末位不含）", { value0: location.start, value1: location.end })}</span><p>{location.text}</p>
  </li>)}</ol>;
}
function Pagination({ page, total, disabled, onPage, label }: { page: number; total: number; disabled: boolean; onPage: (page: number) => void; label: string }) {
  const t = useBusinessText(messages);
  return <nav className={styles.pagination} aria-label={label}>
    <Button size="small" disabled={disabled || page <= 1} onClick={() => onPage(page - 1)}>{t("上一页")}</Button>
    <span>{t("第 {value0} 页 / {value1} 页 · 共 {value2} 条", { value0: page, value1: Math.max(1, Math.ceil(total / 20)), value2: total })}</span>
    <Button size="small" disabled={disabled || page * 20 >= total} onClick={() => onPage(page + 1)}>{t("下一页")}</Button>
  </nav>;
}

export function EnterpriseKnowledgeView({ props, state: s, controller: c }: {
  props: EnterpriseKnowledgeProps; state: EnterpriseKnowledgeState; controller: EnterpriseKnowledgeController;
}) {
  const t = useBusinessText(messages);
  const [activeTab, setActiveTab] = useState("documents");
  const busy = !!s.pending, blocked = busy || s.denied || s.suspended;
  const manage = props.permissions.manage, write = manage && props.permissions.operate;
  const canQuestion = props.questionsEnabled === true && props.permissions.operate && props.permissions.query;
  const importId = `enterprise-knowledge-import-${props.enterprise?.id}`;
  const display = s.question ? knowledgeQuestionDisplay({ ...s.question, citations: [...s.question.citations] }) : null;
  return <section className={props.embedded ? styles.workbench : `${base.workbench} ${styles.workbench}`} aria-label={t("企业资料与来源问答")} aria-busy={busy} data-knowledge-view="library">
    {(busy) && <AiProgress phase={s.pending === "submit" ? "preparing" : "retrieving"} />}
    {!props.embedded && <PageHeading className={base.heading} eyebrow={t("AI-iTrade / 企业资料")} title={t("企业资料与来源问答")}
      description={t("{value0} · 管理本人资料，核对回答依据", { value0: props.enterprise?.name ?? t("未选择企业") })} />}
    <p className={base.hint}>{t("当前仅展示本人的资料与问题。检索按词项匹配；CSV 展示解析后的 Row N 字段文本。原文更新时间表示当前版本。")}</p>
    {!write && <Alert type="info" showIcon title={t("资料只读")} description={t("导入、创建和编辑还需企业操作与知识管理权限。")} />}
    {localizeMessage(t, s.error) && <div role="alert"><Alert type="error" showIcon title={localizeMessage(t, s.error)} /></div>}
    {localizeMessage(t, s.notice) && <p role="status" className={base.hint}>{localizeMessage(t, s.notice)}</p>}
    {busy && <div role="status" aria-live="polite"><Spin size="small" />{t(" 正在核验并读取资料…")}</div>}
    {s.suspended && <Button onClick={() => void c.resume()}>{t("重新加载当前企业资料")}</Button>}
    <input id={importId} type="file" aria-label={t("导入文本或CSV资料")} hidden accept=".txt,.md,.csv,text/plain,text/markdown,text/csv" disabled={busy || s.denied || !write}
      onChange={event => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ""; if (file && document.visibilityState === "visible") void c.importFile(file, true); }} />
    {!s.denied && !s.suspended && <RetainedTabs preRender active={activeTab} onChange={setActiveTab} label={t("企业资料与来源问答")} tabs={[
      { id: "documents", label: t("本人资料"), view: <div className={s.draft ? styles.documentGrid : undefined}>
      {manage ? <section className={base.panel} aria-label={t("本人资料管理")}>
        <div className={base.detailHeading}><h2>{t("本人资料")}</h2><div className={styles.actions}>
          <Select aria-label={t("资料状态")} value={s.status} disabled={blocked} options={[{ value: "all", label: t("全部状态") }, { value: "active", label: t("有效") }, { value: "inactive", label: t("已停用") }]}
            onChange={value => void c.loadDocuments(1, value)} />
          <Button disabled={blocked} onClick={() => void c.loadDocuments()}>{t("刷新资料")}</Button>
          <Button disabled={blocked || !write || !!s.draft} onClick={c.newDocument}>{t("新建文本资料")}</Button>
          <Button disabled={blocked || !write} onClick={() => document.getElementById(importId)?.click()}>{t("导入文本 / CSV")}</Button>
        </div></div>
        <p className={base.hint}>{t("UTF-8 .txt / .md / .csv，最多 50KiB。停用的资料不会用于检索和回答。")}</p>
        {s.documents ? <>
          {s.documents.items.length ? <ul className={base.records}>{s.documents.items.map(item => <li key={item.id}>
            <div><strong>{item.title}</strong><small>{item.documentCode} · {item.status === "active" ? t("有效") : t("已停用")}</small>
              <small>{t("当前版本：{value0}{value1}", { value0: formatTime(item.updatedAt), value1: item.sourceFilename ? ` · ${item.sourceFilename}` : "" })}</small></div>
            <div className={styles.actions}><Button disabled={blocked} onClick={() => void c.openDocument(item.id)}>{t("查看原文")}</Button>
              <Button disabled={blocked || !write || !!s.draft} onClick={() => void c.openDocument(item.id, true)}>{t("编辑 / 停用")}</Button></div>
          </li>)}</ul> : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t("还没有本人资料，可新建文本或导入资料")} />}
          <Pagination label={t("资料分页")} page={s.documents.page} total={s.documents.total} disabled={blocked} onPage={page => void c.loadDocuments(page)} />
        </> : !busy && <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t("请刷新资料列表")} />}
      </section> : <Alert type="info" showIcon title={t("资料管理未授权")} description={t("知识查询权限仍可用于下方词项检索。")} />}

      {s.draft && <section className={base.panel} aria-label={t("编辑资料")}>
        <h2>{s.draft.id ? t("编辑资料") : t("新建文本资料")}</h2>
        <form className={styles.form} onSubmit={event => { event.preventDefault(); void c.save(); }}>
          <label>{t("资料编号")}<Input aria-label={t("资料编号")} value={s.draft.documentCode} disabled={blocked || !!s.draft.id} maxLength={80}
            onChange={event => c.changeDraft({ documentCode: event.target.value })} placeholder={t("例如 DOC-001")} /></label>
          <label>{t("标题")}<Input aria-label={t("资料标题")} value={s.draft.title} disabled={blocked} maxLength={160} onChange={event => c.changeDraft({ title: event.target.value })} /></label>
          <label>{t("正文")}<Input.TextArea aria-label={t("资料正文")} value={s.draft.content} disabled={blocked} maxLength={50000} rows={9} onChange={event => c.changeDraft({ content: event.target.value })} /></label>
          {s.draft.id && <label>{t("状态")}<Select aria-label={t("编辑资料状态")} value={s.draft.status} disabled={blocked} options={[{ value: "active", label: t("有效") }, { value: "inactive", label: t("停用") }]}
            onChange={status => c.changeDraft({ status })} /></label>}
          {s.draft.expectedUpdatedAt && <p className={base.hint}>{t("编辑基准版本：{value0}", { value0: formatTime(s.draft.expectedUpdatedAt) })}</p>}
          <div className={styles.actions}><Button type="primary" htmlType="submit" disabled={blocked || !write || !s.draft.title.trim() || !s.draft.content.trim() || !s.draft.documentCode.trim()}>{t("保存资料")}</Button>
            <Button disabled={blocked} onClick={c.closeDraft}>{t("取消编辑")}</Button>
            {s.draft.id && <Button disabled={blocked} onClick={() => void c.readLatest()}>{t("读取当前原文以合并")}</Button>}</div>
          {s.document && s.document.id === s.draft.id && <aside className={styles.latest}>
            <h3>{t("重新读取的原文 · {value0}", { value0: formatTime(s.document.updatedAt) })}</h3><pre>{s.document.content}</pre>
            <Button disabled={blocked} onClick={c.adoptLatestVersion}>{t("已人工合并，采用此版本标识")}</Button>
          </aside>}
        </form>
      </section>}
      </div> },
      ...(props.permissions.query ? [
        { id: "search", label: t("词项检索"), view: <section className={base.panel} aria-label={t("词项检索")}>
        <h2>{t("检索本人资料")}</h2><p className={base.hint}>{t("输入资料中的关键词，先查看命中的原文摘录，再核对当前来源。词项覆盖只描述匹配程度，不表示全文覆盖。")}</p>
        <form className={styles.form} onSubmit={event => { event.preventDefault(); void c.search(); }}>
          <label>{t("检索内容")}<Input aria-label={t("检索内容")} value={s.query} disabled={blocked} maxLength={500} onChange={event => c.setQuery(event.target.value)} placeholder={t("例如：售后响应时限")} /></label>
          <Button htmlType="submit" disabled={blocked || !s.query.trim()}>{t("检索本人资料")}</Button>
        </form>
        {s.search?.result === "REFUSED" && <Alert type="info" showIcon title={t("没有足够依据")} description={t("请补充资料或缩小问题范围；本次没有调用模型。")} />}
        {!s.search && !busy && <p className={base.hint}>{t("检索后将在这里显示有依据的原文片段；检索本身不会调用模型。")}</p>}
        {s.search?.citations.map(evidence => <article key={evidence.documentId} className={styles.evidence}>
          <h3>{evidence.title}</h3><p className={base.hint}>{t("{value0} · 当前版本 {value1} · 词项覆盖 {value2}%", { value0: evidence.documentCode, value1: formatTime(evidence.updatedAt), value2: Math.round(evidence.evidenceCoverage * 100) })}</p>
          <Locations evidence={evidence} />
          <Button disabled={blocked} onClick={() => void c.source(evidence)}>{t("重新核验并查看来源")}</Button>
        </article>)}
      </section> },
        { id: "questions", label: t("来源问答"), view: <section className={base.panel} aria-label={t("本人来源问答")}>
        <h2>{t("来源问答")}</h2>
        {!props.questionsEnabled && <Alert type="info" showIcon title={t("问答暂未开放")} description={t("资料管理和词项检索可用；模型问答需完成来源与权限校验后开放。")} />}
        <div className={styles.questionLayout}><div>
        <form className={styles.form} onSubmit={event => { event.preventDefault(); void c.submitQuestion(); }}>
          <label>{t("你的问题")}<Input.TextArea aria-label={t("你的问题")} rows={3} maxLength={500} value={s.questionQuery} disabled={blocked || !canQuestion || !!s.questionBinding}
            onChange={event => c.setQuestionQuery(event.target.value)} /></label>
          <div className={styles.actions}><Button type="primary" htmlType="submit" disabled={blocked || !canQuestion || !s.questionQuery.trim()}>{s.questionBinding ? t("重试原请求") : t("提交问题")}</Button>
            <Button disabled={blocked || !canQuestion || !s.questionBinding} onClick={c.newQuestion}>{t("另提新问题")}</Button>
            <Button disabled={blocked} onClick={() => void c.loadHistory(1)}>{t("加载本人问题历史")}</Button></div>
        </form>
        <p className={base.hint}>{t("问题与回答保留七天。失败或状态未知时沿用原请求键；刷新结果只读取同一任务。")}</p>
        {s.history && <>
          {!s.history.items.length && <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t("七天内暂无本人问题")} />}
          <ul className={base.records}>{s.history.items.map(item => <li key={item.id}><div><strong>{item.query}</strong><small>{t(questionStatus[item.status])} · {formatTime(item.createdAt)}</small></div>
            <Button disabled={blocked} onClick={() => void c.openQuestion(item.id)}>{t("查看问题")}</Button></li>)}</ul>
          <Pagination label={t("问题历史分页")} page={s.history.page} total={s.history.total} disabled={blocked} onPage={page => void c.loadHistory(page)} />
        </>}
        </div><div className={styles.currentAnswer} aria-live="polite" data-knowledge-result>
        <h3>{t("当前回答")}</h3>
        {!s.question || !display ? <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t("提交问题或查看本人历史后，回答和来源依据会显示在这里。")} /> : <article>
          <div className={base.detailHeading}><h4>{t(display.label)}</h4><Button disabled={blocked} onClick={() => void c.openQuestion(s.question!.id)}>{t("刷新同一任务")}</Button></div>
          {display.state === "failed" || display.state === "refused" ? <Alert type={display.state === "failed" ? "error" : "warning"} showIcon title={t(display.message)}
            description={display.state === "failed" ? t("先刷新同一任务核实结果；本操作不会重新调用模型。") : t("请补充相关资料或缩小问题范围。")} /> : <p>{t(display.message)}</p>}
          {display.answer && <p className={styles.answer}>{display.answer}</p>}
          <details className={styles.records} data-knowledge-records><summary>{t("来源与运行记录")}</summary><dl>
            {[[t("问题 ID"), s.question.id], [t("创建时间"), formatTime(s.question.createdAt)], [t("更新时间"), formatTime(s.question.updatedAt)], [t("失败代码"), s.question.failureCode ?? t("无")]].map(([label, value], fieldIndex) => <div key={fieldIndex}><dt>{label}</dt><dd>{value}</dd></div>)}
          </dl></details>
          {s.question.citations.length > 0 && <h4 className={styles.sourceHeading}>{t("回答依据 · 原文摘录")}</h4>}
          {s.question.citations.map(evidence => <article className={styles.evidence} key={evidence.documentId}><h4>{evidence.title}</h4><p className={base.hint}>{t("当前版本 {value0}", { value0: formatTime(evidence.updatedAt) })}</p><Locations evidence={evidence} />
            <Button disabled={blocked} onClick={() => void c.citation(evidence)}>{t("查看当前引用来源")}</Button></article>)}
          {display.answer && <p className={base.hint}>{t("下一步：重新核验引用来源，核对版本和位置后再用于业务判断。")}</p>}
        </article>}
        </div></div>
      </section> },
      ] : []),
    ]} />}


    {s.document && !s.draft && <Modal title={t("当前保存原文")} open onCancel={c.closeSource} destroyOnHidden width={720} footer={<>
      {canQuestion && s.document.status === "active" && <Button type="primary" disabled={blocked} onClick={() => {
        const title = s.document?.title;
        c.newQuestion();
        c.setQuestionQuery(t("关于《{value0}》，", { value0: title ?? "" }));
        c.closeSource();
        setActiveTab("questions");
      }}>{t("基于我的资料提问")}</Button>}
      <Button onClick={c.closeSource}>{t("关闭原文")}</Button>
    </>}>
      <h3>{s.document.title}</h3><p>{s.document.documentCode} · {s.document.status === "active" ? t("有效") : t("已停用")}</p>
      <p>{t("当前版本：{value0}", { value0: formatTime(s.document.updatedAt) })}</p><p className={base.hint}>{t("以下为当前保存文本；可按当前权限重读不可变历史版本。")}</p><pre className={styles.text}>{s.document.content}</pre>
      <KnowledgeDocumentHistory key={JSON.stringify([props.sessionKey, props.enterprise!.id, s.document.id, s.document.updatedAt])}
        api={props.api} enterpriseId={props.enterprise!.id} documentId={s.document.id} />
    </Modal>}
    {s.source && <Modal title={t("重新核验的当前来源")} open onCancel={c.closeSource} destroyOnHidden width={720} footer={<Button onClick={c.closeSource}>{t("关闭来源")}</Button>}>
      {s.source.questionId ? <><h3>{s.source.title}</h3><p>{t("当前版本：{value0}", { value0: formatTime(s.source.updatedAt) })}</p>
        <details className={styles.records} data-knowledge-records><summary>{t("来源与运行记录")}</summary><p className={base.hint}>{t("展开查看当前保存全文、校验值与原来源说明。")}</p>
          <KnowledgeCitationDetails source={{ ...s.source, questionId: s.source.questionId }} immutableHistoryAvailable /></details></> : <>
        <h3>{s.source.title}</h3><p>{s.source.documentCode}</p><p>{t("当前版本：{value0}", { value0: formatTime(s.source.updatedAt) })}</p>
        <pre className={styles.text}>{s.source.content}</pre><details className={styles.records} data-knowledge-records><summary>{t("来源与运行记录")}</summary>
          <p className={styles.hash}>{t("当前文本 SHA-256：{value0}", { value0: s.source.checksum })}</p></details>
      </>}
      <Locations evidence={s.source} />
    </Modal>}
  </section>;
}

function Connected({ props }: { props: EnterpriseKnowledgeProps }) {
  const [controller] = useState(() => createEnterpriseKnowledgeController({ api: props.api, enterpriseId: props.enterprise!.id, permissions: props.permissions, questionsEnabled: props.questionsEnabled }));
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  useLayoutEffect(() => { controller.setApi(props.api); }, [controller, props.api]);
  useLayoutEffect(() => { void controller.start(); return () => controller.dispose(); }, [controller]);
  useEffect(() => {
    const clear = () => controller.clearPrivate();
    const visibility = () => { if (document.visibilityState !== "visible") clear(); };
    window.addEventListener("blur", clear); window.addEventListener("pagehide", clear); document.addEventListener("visibilitychange", visibility);
    return () => { window.removeEventListener("blur", clear); window.removeEventListener("pagehide", clear); document.removeEventListener("visibilitychange", visibility); };
  }, [controller]);
  return <EnterpriseKnowledgeView props={props} state={state} controller={controller} />;
}

/** Host controls authorized enterprise, effective permissions and identity lifecycle. No second auth shell. */
export function EnterpriseKnowledgePanel(props: EnterpriseKnowledgeProps) {
  const t = useBusinessText(messages);
  if (!props.enterprise) return <Empty description={t("请先选择已授权企业")} />;
  if (!props.permissions.view) return <Alert type="warning" showIcon title={t("当前没有企业资料访问权限")} />;
  const key = JSON.stringify([props.sessionKey, props.enterprise.id, props.permissions.view, props.permissions.operate, props.permissions.manage, props.permissions.query, props.questionsEnabled === true]);
  return <Connected key={key} props={props} />;
}
