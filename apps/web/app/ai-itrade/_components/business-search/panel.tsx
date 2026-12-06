"use client";
import { useBusinessText } from "../business-locale/context";
import { messages } from "./messages";
import { localizeMessage } from "../business-overview/ui-text";

import { useEffect, useState, useSyncExternalStore } from "react";
import { validSearchId } from "./model";
import { createBusinessSearchController, type BusinessSearchController, type BusinessSearchState } from "./state";
import type { BusinessSearchProps, SearchKind } from "./types";
import styles from "./styles.module.css";

export function BusinessSearchView({ props, state, controller: c }: { props: BusinessSearchProps; state: BusinessSearchState; controller: BusinessSearchController }) {
  const t = useBusinessText(messages);
  // A changed binding renders no old private data even before effect cleanup aborts the request.
  const current = state.identityKey === props.identityKey && state.enterpriseId === props.enterpriseId;
  const enabled = current && !!props.identityKey.trim() && validSearchId(props.enterpriseId) && !state.denied && !state.suspended;
  const result = current ? state.result : null, query = current ? state.query : null;
  return <section className={styles.panel} aria-labelledby="business-search-title">
    <header><h1 id="business-search-title">{t("业务记录搜索")}</h1><p>{t("在当前企业可访问的营销任务或贸易文档标题中搜索。")}</p></header>
    {!props.identityKey.trim() || !validSearchId(props.enterpriseId) ? <p role="status">{t("请先登录并选择企业。")}</p> : <>
      <form className={styles.form} role="search" onSubmit={event => { event.preventDefault(); void c.submit(props.onQueryChange); }}>
        <label className={styles.kind}>{t("记录类型")}<select value={current ? state.kind : "marketing-task"} disabled={!enabled}
          onChange={event => c.selectKind(event.target.value as SearchKind)}>
          <option value="marketing-task">{t("营销任务")}</option><option value="trade-document">{t("贸易文档")}</option>
        </select></label>
        <label className={styles.keyword}>{t("标题关键词")}<input type="search" value={current ? state.draft : ""} disabled={!enabled}
          aria-describedby="business-search-help" placeholder={t("输入标题关键词")} onChange={event => c.edit(event.target.value)} /></label>
        <button type="submit" disabled={!enabled || state.pending}>{state.pending ? t("搜索中…") : t("搜索")}</button>
      </form>
      <p id="business-search-help" className={styles.help}>{t("输入 1–80 个字符，按 Enter 搜索；每次只搜索一种记录。")}</p>
      <div aria-live="polite" aria-atomic="true">
        {current && localizeMessage(t, state.error) && <p role="alert">{localizeMessage(t, state.error)}</p>}
        {current && localizeMessage(t, state.error) && !state.denied && !state.suspended && <button type="button" disabled={state.pending} onClick={() => void c.retry(props.onQueryChange)}>{t("重试搜索")}</button>}
        {current && state.denied && <p role="status">{t("请重新验证当前登录身份与企业权限。")}</p>}
        {current && state.suspended && <p role="status">{t("身份已变化，请等待企业上下文重新验证。")}</p>}
        {current && state.pending && <p role="status">{t("正在搜索当前企业的{value0}…", { value0: state.kind === "marketing-task" ? t("营销任务") : t("贸易文档") })}</p>}
        {enabled && !state.pending && !localizeMessage(t, state.error) && !result && <p role="status">{t("输入关键词并搜索当前企业业务记录。")}</p>}
        {result && query && <p role="status">{t("{value0}共 {value1} 条匹配记录 · 第 {value2} 页", { value0: query.kind === "marketing-task" ? t("营销任务") : t("贸易文档"), value1: result.total, value2: result.page })}</p>}
        {result && result.items.length === 0 && <p>{t("当前页没有匹配记录。{value0}", { value0: result.total > 0 ? t("可返回前一页查看。") : t("可调整关键词或记录类型后重试。") })}</p>}
      </div>
      {result && <ul className={styles.results} aria-label={t("搜索结果")}>
        {result.items.map(item => <li key={item.id} className={styles.result}>
          <button type="button" className={styles.title} onClick={() => c.open(item, props.identityKey, props.enterpriseId, props.onOpen)}>{item.title}</button>
          <p>{t("版本 {value0} · ", { value0: item.revision })}<time dateTime={item.updatedAt}>{item.updatedAt.replace("T", " ").replace(".000Z", " UTC")}</time>{item.synthetic ? t(" · 合成样本") : ""}</p>
        </li>)}
      </ul>}
      {result && query && result.total > 0 && <nav className={styles.pagination} aria-label={t("搜索结果分页")}>
        <button type="button" disabled={!enabled || state.pending || result.page <= 1} onClick={() => void c.page(result.page - 1, props.onQueryChange)}>{t("上一页")}</button>
        <span>{t("第 {value0} 页 / {value1} 页", { value0: result.page, value1: Math.ceil(result.total / result.pageSize) })}</span>
        <button type="button" disabled={!enabled || state.pending || result.page >= 10000 || result.page * result.pageSize >= result.total}
          onClick={() => void c.page(result.page + 1, props.onQueryChange)}>{t("下一页")}</button>
      </nav>}
    </>}
  </section>;
}

/** Mount inside the existing authenticated ITradeShell client host. */
export function BusinessSearchPanel(props: BusinessSearchProps) {
  const [controller] = useState(() => createBusinessSearchController(props));
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  useEffect(() => {
    controller.bind({ api: props.api, identityKey: props.identityKey, enterpriseId: props.enterpriseId });
    void controller.start();
    return () => controller.dispose();
  }, [controller, props.api, props.identityKey, props.enterpriseId]);
  return <BusinessSearchView props={props} state={state} controller={controller} />;
}
