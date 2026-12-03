"use client";

import { AiProgress } from "../ai-progress/ai-progress";

import { useEffect, useLayoutEffect, useState, useSyncExternalStore } from "react";
import { Alert, Empty } from "antd";
import { PageHeading } from "@aij/ui";
import { formatOverviewTime } from "../business-overview/model";
import base from "../business-overview/business-overview.module.css";
import { statusLabels } from "./model";
import { createBusinessQuestionsController, type BusinessQuestionsController, type BusinessQuestionsState } from "./state";
import { metricLabels, questions, type BusinessQuestionsProps, type QuestionId } from "./types";
import styles from "./questions.module.css";

export function BusinessQuestionsView({ props, state: s, controller: c }: {
  props: BusinessQuestionsProps; state: BusinessQuestionsState; controller: BusinessQuestionsController;
}) {
  const busy = !!s.pending, canExecute = props.permissions.operate && props.executeAllowed && props.readRunAllowed;
  const blocked = busy || s.denied, d = s.detail, q = d?.question;
  return <section className={`${base.workbench} ${styles.questions}`} aria-label="五个预设业务问数" aria-busy={busy}>
    {(busy || q?.status === "queued" || q?.status === "running") && <AiProgress phase={q?.status === "running" ? "generating" : q?.status === "queued" ? "queued" : "retrieving"} />}
    <PageHeading className={base.heading} eyebrow="AI-iTrade / 业务问数" title="五个预设业务问数"
      description={`${props.enterprise?.name ?? "未选择企业"} · 基于已保存业务记录，核对事实与后续人工检查项`} />
    <p className={base.hint}>仅统计当前企业及当前账号可见的业务记录。数量不代表收入、增长或效率；模型叙述仅供人工核实，不构成法律结论。</p>
    {!canExecute && <Alert type="info" showIcon title="当前为只读模式" description="可查看已授权历史；发起和同步原 Run 需要业务操作、AI 执行及 Run 读取权限。" />}
    {s.error && <div role="alert"><Alert type="error" showIcon title={s.error} /></div>}
    {s.notice && <p role="status" className={base.hint}>{s.notice}</p>}
    <section className={base.panel} aria-label="选择预设问题">
      <h2>选择问题</h2>
      <div className={styles.choices} role="group" aria-label="五个固定问题">
        {(Object.keys(questions) as QuestionId[]).map(id => <button type="button" key={id} aria-pressed={s.selected === id}
          disabled={blocked || !!s.binding} onClick={() => c.select(id)}><span>{id.toUpperCase()}</span>{questions[id].title}</button>)}
      </div>
      <div className={styles.actions}>
        <button type="button" className={styles.primary} disabled={blocked || !canExecute} onClick={() => void c.submit()}>{s.binding ? "重试原请求（沿用请求键）" : "发起问数"}</button>
        <button type="button" disabled={blocked || !canExecute || !s.binding} onClick={() => c.newQuestion()}>另建一次问数</button>
      </div>
      {s.binding && <p className={base.hint}>已绑定 {s.binding.questionId.toUpperCase()}。请求失败、结果未知或重复操作均沿用原请求键；另建可能产生一次新的模型调用。</p>}
      {s.pending === "create" && <p role="status">正在提交原请求并读取状态…</p>}
    </section>
    <div className={styles.columns}>
      <section className={base.panel} aria-label="本人的问数历史">
        <div className={base.detailHeading}><h2>本人的问数历史</h2><button type="button" disabled={blocked} onClick={() => void c.page()}>刷新历史</button></div>
        <p className={base.hint}>每次列表、详情和导出均由服务端重新核验来源权限。</p>
        {s.pending === "history" && <p role="status">正在加载第 {s.requestedPage} 页历史…</p>}
        {s.history && <>
          <p className={base.hint}>共 {s.history.total} 条 · 每页 {s.history.pageSize} 条</p>
          {s.history.items.length === 0 ? <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无已保存问数，请选择预设问题发起" />
            : <ul className={styles.history}>{s.history.items.map(item => <li key={item.id}>
              <button type="button" disabled={blocked} aria-pressed={q?.id === item.id} onClick={() => void c.open(item.id)}>
                <strong>{item.title}</strong><span>{statusLabels[item.status]} · {formatOverviewTime(item.createdAt)}</span>
              </button>
            </li>)}</ul>}
          <nav className={base.pagination} aria-label="问数历史分页">
            <button type="button" disabled={blocked || s.history.page <= 1} onClick={() => void c.page(s.history!.page - 1)}>上一页</button>
            <span aria-live="polite">第 {s.history.page} 页 / {Math.max(1, Math.ceil(s.history.total / s.history.pageSize))} 页</span>
            <button type="button" disabled={blocked || s.history.page * s.history.pageSize >= s.history.total} onClick={() => void c.page(s.history!.page + 1)}>下一页</button>
          </nav>
        </>}
      </section>
      <section className={base.panel} aria-label="问数详情">
        <div className={base.detailHeading}><h2>问数详情</h2><div className={styles.actions}>
          <button type="button" disabled={blocked || !d || !canExecute} onClick={() => void c.refresh()}>同步原 Run</button>
          <button type="button" disabled={blocked || !d || !props.permissions.export || !props.onExport}
            title={!props.onExport ? "宿主导出尚未接入" : !props.permissions.export ? "缺少导出权限" : "重新核验来源后导出业务 JSON"}
            onClick={() => void c.exportVersion()}>导出 JSON</button>
        </div></div>
        {s.pending === "detail" && <p role="status">正在重新核验并加载详情…</p>}
        {s.pending === "refresh" && <p role="status">正在同步同一个 Run，不会另建模型请求…</p>}
        {s.pending === "export" && <p role="status">正在重新核验来源及导出权限…</p>}
        {!d && s.pending !== "detail" && <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="发起问数或选择历史记录查看详情" />}
        {d && q && <>
          <h3>{q.title}</h3>
          <p role="status" className={styles.status}>{statusLabels[q.status]}</p>
          {(q.status === "queued" || q.status === "running") && <p className={base.hint}>尚无已完成答案，可手动同步原 Run。结果未知时请保留当前请求。</p>}
          {q.status === "failed" && <Alert type="error" showIcon title="本次问数未生成有效答案" description={`错误码：${q.errorCode ?? "未提供"}。原 Run 与 Trace 保留；可同步原 Run，不会自动重新收费。`} />}
          {q.status === "empty" && <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="本次统计范围暂无记录，已保存空快照，未调用模型" />}
          <div className={base.range}>
            <p>统计范围：{formatOverviewTime(d.snapshot.from)}（含）至 {formatOverviewTime(d.snapshot.to)}（不含）</p>
            <p>显示时区：Asia/Shanghai · 截止时间：{formatOverviewTime(d.snapshot.asOf)}</p>
            <p>记录范围：{d.snapshot.recordVisibility === "own-or-assigned" ? "本人及明确分派的记录" : "当前授权企业记录"}</p>
            {d.snapshot.synthetic && <p className={base.synthetic}>合成测试数据，不代表真实业务统计。</p>}
          </div>
          <h3>保存时的事实数量</h3>
          <dl className={styles.facts}>{d.snapshot.metrics.map(metric => <div key={metric.id}><dt>{metricLabels[metric.id]}</dt><dd>{metric.value?.toLocaleString("zh-CN")}</dd></div>)}</dl>
          <details className={styles.definitions}><summary>统计口径</summary>{d.snapshot.metrics.map(metric => <p key={metric.id}>{metricLabels[metric.id]}：{metric.definition} · 时间字段 {metric.timeField} · 去重字段 {metric.dedupKey}</p>)}</details>
          {d.answer && <section className={styles.answer} aria-label="待人工核实的模型叙述">
            <h3>待人工核实的模型叙述</h3><p>{d.answer.summary}</p>
            <ul>{d.answer.observations.map(item => <li key={item.metricId}><strong>{metricLabels[item.metricId]}</strong>：{item.text}</li>)}</ul>
            {d.answer.nextChecks.length > 0 && <><h4>建议后续人工核实</h4><ul>{d.answer.nextChecks.map((item, index) => <li key={`${item.metricId}:${index}`}>{metricLabels[item.metricId]}：{item.text}</li>)}</ul></>}
          </section>}
          <section aria-label="统计来源"><h3>统计来源</h3>
            <p className={base.hint}>本次去重父记录共 {d.snapshot.sourceRecordIds.length} 条，展示 {d.snapshot.sources.length} 条引用（最多十条）。事实总数来自完整快照，不以引用条数替代。</p>
            <ul className={styles.sources}>{d.snapshot.sources.map(row => <li key={`${row.metricId}:${row.id}`}><a href={row.href}>{row.title}</a><small>{metricLabels[row.metricId]} · {formatOverviewTime(row.createdAt)}</small></li>)}</ul>
          </section>
          <details className={styles.definitions}><summary>运行与记录信息</summary><p>记录：{q.id}</p><p>Run：{q.runId ?? "未关联"}</p><p>Trace：{q.traceId ?? "未提供"}</p><p>更新时间：{formatOverviewTime(q.updatedAt)}</p></details>
        </>}
      </section>
    </div>
  </section>;
}

function BusinessQuestionsSession(props: BusinessQuestionsProps & { enterprise: NonNullable<BusinessQuestionsProps["enterprise"]> }) {
  const [controller] = useState(() => createBusinessQuestionsController({ ...props, enterpriseId: props.enterprise.id, synthetic: props.enterprise.synthetic }));
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  useLayoutEffect(() => { void controller.start(); return () => controller.dispose(); }, [controller]);
  useEffect(() => { controller.setApi(props.api); }, [controller, props.api]);
  useEffect(() => { controller.setOnExport(props.onExport); }, [controller, props.onExport]);
  return <BusinessQuestionsView props={props} state={state} controller={controller} />;
}

/** Every identity/enterprise/permission boundary commits an empty private view immediately. */
export function BusinessQuestionsPanel(props: BusinessQuestionsProps) {
  if (!props.enterprise || !props.sessionKey || !props.permissions.view) return <section className={base.workbench}><h1>五个预设业务问数</h1><p role="status">请选择已授权企业并核验登录及查看权限。</p></section>;
  const key = JSON.stringify([props.sessionKey, props.enterprise.id, props.enterprise.synthetic, props.permissions.view, props.permissions.operate, props.permissions.export, props.executeAllowed, props.readRunAllowed, !!props.onExport]);
  return <BusinessQuestionsSession key={key} {...props} enterprise={props.enterprise} />;
}
