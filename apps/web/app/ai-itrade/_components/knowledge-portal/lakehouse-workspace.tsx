"use client";
import { useBusinessText } from "../business-locale/context";
import { messages } from "./messages";
import { localizeMessage } from "../business-overview/ui-text";

import { cloneElement, isValidElement, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { CatalogCorrectionsProps } from "../catalog-corrections/types";
import type { Batch, Row } from "../industry-catalog/types";
import { batchLabels, rowLabels } from "../industry-catalog/model";
import type { IndexDetail } from "../knowledge-index/types";
import { contextKey, loadedBatchRows, loadedLineage } from "./model";
import { RetainedTabs } from "./retained-tabs";
import { createLakehouseController, type LakehouseController, type LakehouseState } from "./state";
import type { LakehouseWorkspaceProps } from "./types";
import styles from "./styles.module.css";

const time = (date: string) => new Date(date).toLocaleString("zh-CN", { hour12: false });
const indexLabels = { ready: "已就绪", building: "构建中", failed: "构建失败" };
function Pager({ page, pageSize, total, label, busy, onPage }: {
  page: number; pageSize: number; total: number; label: string; busy: boolean; onPage: (page: number) => void;
}) {
  const t = useBusinessText(messages);
  return <nav className={styles.pager} aria-label={label}>
    <span>{t("第 {value0} / {value1} 页 · 每页 {value2} · 共 {value3}", { value0: page, value1: Math.max(1, Math.ceil(total / pageSize)), value2: pageSize, value3: total })}</span>
    <div className={styles.actions}><button type="button" className={styles.button} disabled={busy || page <= 1} onClick={() => onPage(page - 1)}>{t("上一页")}</button>
      <button type="button" className={styles.button} disabled={busy || page * pageSize >= total} onClick={() => onPage(page + 1)}>{t("下一页")}</button></div>
  </nav>;
}

function IndexReference({ index, open }: { index: IndexDetail; open?: (id: string) => void }) {
  const t = useBusinessText(messages);
  return <article className={styles.indexReference}>
    <strong>{index.title}</strong><span>{t("{value0} · 索引 V{value1} · {value2}", { value0: t(indexLabels[index.state]), value1: index.indexVersion, value2: index.active ? t("当前有效") : t("非当前有效") })}</span>
    <small>{t("来源 V{value0} · {value1} 个实际分块", { value0: index.source.sourceRevision, value1: index.chunkCount })}</small>
    <details><summary>{t("索引与来源标识")}</summary><dl className={styles.metadata}>
      <div><dt>{t("索引 ID")}</dt><dd>{index.id}</dd></div><div><dt>{t("来源 ID")}</dt><dd>{index.source.documentId}</dd></div>
      <div><dt>{t("来源类型")}</dt><dd>{index.source.kind}</dd></div><div><dt>{t("发布 ID")}</dt><dd>{index.source.publicationId ?? t("无（私有资料）")}</dd></div>
      <div><dt>{t("内容 SHA-256")}</dt><dd>{index.contentDigest}</dd></div><div><dt>{t("分块器版本")}</dt><dd>{index.chunkerVersion}</dd></div>
      <div><dt>{t("创建时间")}</dt><dd>{time(index.createdAt)}</dd></div><div><dt>{t("更新时间")}</dt><dd>{time(index.updatedAt)}</dd></div>
      <div><dt>{t("失败代码")}</dt><dd>{index.failureCode ?? t("无")}</dd></div>
    </dl></details>
    {open && <button type="button" className={styles.button} onClick={() => open(index.id)}>{t("打开原分块索引")}</button>}
  </article>;
}

function Lineage({ batch, indexes, indexLoaded, openIndex, openCatalog }: {
  batch: Batch; indexes: readonly IndexDetail[]; indexLoaded: boolean; openIndex?: (id: string) => void; openCatalog: () => void;
}) {
  const t = useBusinessText(messages);
  const lineage = loadedLineage(batch, indexes);
  return <section className={styles.lineage} aria-label={t("所选批次的资料版本与索引引用")}>
    <header className={styles.lineageHeading}><div><p className={styles.eyebrow}>{t("已载入批次 / 版本引用")}</p><h2>{t("从导入行追溯到持久索引")}</h2></div><span className={styles.darkBadge}>{t("分块词项检索")}</span></header>
    <p className={styles.lineageHint}>{t("仅连接所选批次与本页索引中，资料 ID、准确版本和内容摘要均相同的私有来源。")}</p>
    <div className={styles.flowHead} aria-hidden="true"><span>{t("导入批次")}</span><span>{t("已保存原知识版本")}</span><span>{t("持久索引引用")}</span></div>
    <div className={styles.flow}>
      <div className={styles.batchNode}><span className={styles.darkBadge}>{t(batchLabels[batch.status])}</span><h3>{t("{value0} 条导入行", { value0: batch.totalRows })}</h3>
        <p>{t("新增 {value0} · 重复 {value1} · 无效 {value2}", { value0: batch.importedRows, value1: batch.duplicateRows, value2: batch.invalidRows })}</p><p>{time(batch.createdAt)}</p>
        <details><summary>{t("批次标识")}</summary><dl className={styles.metadata}><div><dt>{t("批次 ID")}</dt><dd>{batch.id}</dd></div>
          <div><dt>{t("行业 / 主题")}</dt><dd>{batch.industry} / {batch.theme}</dd></div><div><dt>{t("输入 SHA-256")}</dt><dd>{batch.inputDigest}</dd></div>
          <div><dt>{t("导入格式")}</dt><dd>{batch.format}</dd></div><div><dt>{t("同一请求重放")}</dt><dd>{batch.idempotentReplay ? t("是") : t("否")}</dd></div></dl></details>
        <button type="button" className={styles.darkButton} onClick={openCatalog}>{t("打开原资料目录")}</button>
      </div>
      <ol className={styles.versionPaths}>{lineage.map(({ row, indexes: references }) => <li className={styles.versionPath} key={row.id}>
        <article className={styles.versionNode}><span>{t("第 {value0} 行", { value0: row.rowNumber })}</span><strong>{t(rowLabels[row.status])}</strong>
          {row.documentId ? <p>{t("原知识版本 V{value0}", { value0: row.revision ?? "" })}</p> : <p>{t("该行未保存原知识版本")}</p>}
          <details><summary>{t("行与原版本标识")}</summary><dl className={styles.metadata}><div><dt>{t("行 ID")}</dt><dd>{row.id}</dd></div><div><dt>{t("资料 ID")}</dt><dd>{row.documentId ?? t("无")}</dd></div>
            <div><dt>{t("准确版本")}</dt><dd>{row.revision ?? t("无")}</dd></div><div><dt>{t("原版本 SHA-256")}</dt><dd>{row.checksum ?? t("无")}</dd></div>
            <div><dt>{t("输入 SHA-256")}</dt><dd>{row.inputDigest}</dd></div><div><dt>{t("错误代码")}</dt><dd>{row.errorCode ?? t("无")}</dd></div></dl></details>
        </article>
        <div className={styles.referenceNode}>{references.length ? references.map(index => <IndexReference key={index.id} index={index} open={openIndex} />)
          : <p className={styles.noReference}>{row.status === "invalid" ? t("未导入，无法建立该行的版本引用。") : !indexLoaded ? t("尚未载入可查询索引。") : t("本页索引没有匹配的准确版本引用。")}</p>}</div>
      </li>)}</ol>
    </div>
    <footer className={styles.lineageFooter}>{t("引用关系仅限当前已载入数据。没有本页匹配不表示资料从未建立索引；可翻阅索引页继续核对。")}</footer>
  </section>;
}

function Governance({ props, state: s, controller: c, openCatalog, openCorrection, canBindCorrection }: {
  props: LakehouseWorkspaceProps; state: LakehouseState; controller: LakehouseController;
  openCatalog: (row?: Row) => void; openCorrection: (row: Row) => void; canBindCorrection: boolean;
}) {
  const t = useBusinessText(messages);
  const busy = !!s.pending, totals = loadedBatchRows(s.batches);
  const detail = useRef<HTMLElement>(null);
  useEffect(() => { if (s.batch) detail.current?.focus({ preventScroll: true }); }, [s.batch]);
  return <div className={styles.governance}>
    <div className={styles.metrics}>
      <article><span>{t("本人导入批次")}</span><strong>{s.batches?.total ?? "—"}</strong><small>{props.permissions.manage ? t("服务端总数 · 当前可访问范围") : t("需知识管理权限")}</small></article>
      <article><span>{t("可访问持久索引")}</span><strong>{s.indexes?.total ?? "—"}</strong><small>{props.permissions.query ? t("服务端总数 · 当前可访问范围") : t("需知识查询权限")}</small></article>
      <article><span>{t("本页批次导入行")}</span><strong>{s.batches ? totals.total : "—"}</strong><small>{s.batches ? t("已载入 {value0} 批 · 新增 {value1} / 重复 {value2}", { value0: s.batches.items.length, value1: totals.imported, value2: totals.duplicate }) : t("读取批次后显示")}</small></article>
      <article><span>{t("本页批次无效行")}</span><strong>{s.batches ? totals.invalid : "—"}</strong><small>{t("导入时字段无效 · 修正进展在原面板核验")}</small></article>
    </div>
    <div className={styles.dataColumns}>
      <section className={styles.card} aria-label={t("已载入导入批次")}>
        <div className={styles.sectionHeading}><h2>{t("治理批次")}</h2><span className={styles.badge}>{t("本人资料")}</span></div>
        <p className={styles.help}>{t("选择批次，读取真实逐行结果。导入与原版本正文在资料目录中查看。")}</p>
        {!props.permissions.manage ? <p className={styles.empty}>{t("当前没有知识管理权限，未请求导入批次。")}</p>
          : s.batches ? <>
            {!s.batches.items.length && <p className={styles.empty}>{t("当前页暂无本人导入批次。可打开资料目录导入本人资料。")}</p>}
            <ul className={styles.batchList}>{s.batches.items.map(batch => <li key={batch.id} data-selected={s.batch?.id === batch.id || undefined}>
              <div><strong>{t(batchLabels[batch.status])}</strong><span>{t("{value0} · {value1} 行", { value0: time(batch.createdAt), value1: batch.totalRows })}</span>
                <small>{t("新增 {value0} / 重复 {value1} / 无效 {value2}", { value0: batch.importedRows, value1: batch.duplicateRows, value2: batch.invalidRows })}</small><code>{batch.id}</code></div>
              <button type="button" className={styles.button} disabled={busy} aria-pressed={s.batch?.id === batch.id} onClick={() => void c.selectBatch(batch.id)}>{t("查看批次")}</button>
            </li>)}</ul>
            <Pager label={t("治理批次分页")} {...s.batches} busy={busy} onPage={page => void c.batchPage(page)} />
          </> : <p className={styles.empty}>{busy ? t("正在读取批次…") : t("尚未读取批次，可刷新工作台。")}</p>}
        {props.permissions.manage && <button type="button" className={styles.button} onClick={() => openCatalog()}>{t("打开资料目录与导入")}</button>}
      </section>
      <section className={styles.card} aria-label={t("已载入持久索引")}>
        <div className={styles.sectionHeading}><h2>{t("持久索引")}</h2><span className={styles.badge}>{t("已载入页")}</span></div>
        <p className={styles.help}>{t("状态与版本来自原索引服务。构建、重建与分块原文由原索引面板处理。")}</p>
        {!props.permissions.query ? <p className={styles.empty}>{t("当前没有知识查询权限，未请求索引列表。")}</p>
          : s.indexes ? <>
            {!s.indexes.items.length && <p className={styles.empty}>{t("当前页暂无可访问持久索引。可前往分块索引核对来源。")}</p>}
            <div className={styles.indexList}>{s.indexes.items.map(index => <IndexReference key={index.id} index={index} open={props.onOpenIndex} />)}</div>
            <Pager label={t("持久索引分页")} {...s.indexes} busy={busy} onPage={page => void c.indexPage(page)} />
          </> : <p className={styles.empty}>{busy ? t("等待顺序读取索引…") : t("尚未读取索引，可刷新工作台。")}</p>}
      </section>
    </div>
    {s.batch ? <section tabIndex={-1} ref={detail} className={styles.batchDetail} aria-label={t("所选批次逐行结果")}>
      <Lineage batch={s.batch} indexes={s.indexes?.items ?? []} indexLoaded={!!s.indexes} openIndex={props.onOpenIndex} openCatalog={() => openCatalog()} />
      {s.batch.rows.some(row => row.status === "invalid") && <section className={styles.card} aria-label={t("所选批次字段无效行")}>
        <h2>{t("字段无效行")}</h2><p className={styles.help}>{t("以下为导入时状态；后续修正次数、处理结果和来源需在原修正面板重新核验。")}</p>
        <ul className={styles.batchList}>{s.batch.rows.filter(row => row.status === "invalid").map(row => <li key={row.id}><div><strong>{t("第 {value0} 行 · {value1}", { value0: row.rowNumber, value1: t(rowLabels[row.status]) })}</strong>
          <code>{row.id}</code><small>{row.errorCode}</small></div>
          {canBindCorrection && props.permissions.operate && props.permissions.manage ? <button type="button" className={styles.button} onClick={() => openCorrection(row)}>{t("打开原失败行修正")}</button>
            : <button type="button" className={styles.button} onClick={() => openCatalog(row)}>{t("在原资料目录核对")}</button>}
        </li>)}</ul>
      </section>}
    </section> : <section className={styles.lineageEmpty}><h2>{t("资料版本血缘")}</h2><p>{t("选择一个已载入批次，查看导入行、已保存原知识版本和本页持久索引的实际引用。")}</p></section>}
  </div>;
}

function LakehouseSession(props: LakehouseWorkspaceProps) {
  const t = useBusinessText(messages);
  const { view, operate, manage, query } = props.permissions;
  const enterpriseId = props.enterprise!.id;
  const controller = useMemo(() => createLakehouseController({ enterpriseId, catalogApi: props.catalogApi,
    indexApi: props.indexApi, permissions: { view, operate, manage, query } }), [enterpriseId, props.catalogApi, props.indexApi, view, operate, manage, query]);
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  const rootRowId = isValidElement<CatalogCorrectionsProps>(props.correctionsView) ? props.correctionsView.props.rowId ?? null : null;
  const [rootSelection, setRootSelection] = useState(rootRowId);
  const [active, setActive] = useState(rootRowId ? "corrections" : "governance"), [targetRow, setTargetRow] = useState<Row | null>(null);
  const [correctionSelection, setCorrectionSelection] = useState<{ row: Row; originalRowId: string | null } | null>(null);
  if (rootSelection !== rootRowId) {
    setRootSelection(rootRowId); setCorrectionSelection(null); setActive(rootRowId ? "corrections" : "governance");
  }
  useLayoutEffect(() => { void controller.start(); return () => controller.dispose(); }, [controller]);
  useEffect(() => {
    const clear = () => controller.clearPrivate(), hidden = () => { if (document.visibilityState !== "visible") clear(); };
    window.addEventListener("pagehide", clear); document.addEventListener("visibilitychange", hidden);
    return () => { window.removeEventListener("pagehide", clear); document.removeEventListener("visibilitychange", hidden); };
  }, [controller]);
  // Pass only the row selector to the supplied original owner. Identity, API, permissions,
  // enable gate, expected-attempt CAS and all editable state remain with that owner.
  const correction = isValidElement<CatalogCorrectionsProps>(props.correctionsView)
    && typeof props.correctionsView.type !== "string" && "rowId" in props.correctionsView.props ? props.correctionsView : null;
  const openCatalog = (row?: Row) => { setTargetRow(row ?? null); setActive("catalog"); };
  const openCorrection = (row: Row) => {
    setCorrectionSelection({ row, originalRowId: correction?.props.rowId ?? null });
    setActive("corrections");
  };
  // A newer root selection from the original catalog takes precedence over our row shortcut.
  const selectedCorrection = correctionSelection && correction?.props.rowId === correctionSelection.originalRowId ? correctionSelection.row : null;
  const busy = !!state.pending;
  return <section className={styles.portal} aria-label={t("数据湖仓")}>
    <header className={styles.heading}><div><p className={styles.eyebrow}>{t("{value0} / 数据治理工作台", { value0: props.enterprise!.name })}</p><h1>{t("数据湖仓")}</h1><p>{t("按真实导入批次，核对原知识版本、失败行和持久索引引用。")}</p></div>
      <div className={styles.actions}>{props.onOpenRag && <button type="button" className={styles.button} onClick={props.onOpenRag}>{t("知识检索 ")}<span aria-hidden="true">↗</span></button>}
        <button type="button" className={`${styles.button} ${styles.primary}`} disabled={busy || state.denied || state.suspended} onClick={() => void controller.reload()}>{t("刷新工作台")}</button></div></header>
    <div className={styles.readOnly}><span className={styles.statusDot} aria-hidden="true" />{t("导入批次 → 已保存原知识版本 → 持久索引")}<span>{t("只读核对")}</span></div>
    {localizeMessage(t, state.error) && <div className={styles.error} role="alert">{localizeMessage(t, state.error)}</div>}
    {busy && <p role="status" className={styles.help}>{state.pending}…</p>}
    {state.suspended && <div className={styles.empty} role="status"><p>{t("资料已收起，请重新加载当前企业。")}</p><button type="button" className={styles.button} onClick={() => { setTargetRow(null); void controller.resume(); }}>{t("重新加载当前企业")}</button></div>}
    {!state.denied && <div hidden={state.suspended} inert={state.suspended || undefined}><RetainedTabs active={active} onChange={setActive} label={t("数据治理视图")} tabs={[
      { id: "governance", label: t("批次与血缘"), view: <Governance props={props} state={state} controller={controller}
        openCatalog={openCatalog} openCorrection={openCorrection} canBindCorrection={!!correction} /> },
      ...(manage ? [{ id: "catalog", label: t("资料目录与导入"), view: <>
        {state.batch && <p className={styles.contextNotice}>{t("所选批次 ")}<code>{state.batch.id}</code>{targetRow && <>{t(" · 第 {value0} 行 ", { value0: targetRow.rowNumber })}<code>{targetRow.id}</code></>}{t("。在下方原目录中打开同一批次，核验原版本或选择失败行。")}</p>}
        {props.catalogView}
      </> }] : []),
      ...(manage && props.correctionsView ? [{ id: "corrections", label: t("失败行修正"), view: <>
        {selectedCorrection && <p className={styles.contextNotice}>{t("当前核验第 {value0} 行 ", { value0: selectedCorrection.rowNumber })}<code>{selectedCorrection.id}</code>{t("；修正提交由下方原面板处理。")}</p>}
        {correction && selectedCorrection ? cloneElement(correction, { rowId: selectedCorrection.id }) : props.correctionsView}
      </> }] : []),
    ]} /></div>}
  </section>;
}

export function LakehouseWorkspace(props: LakehouseWorkspaceProps) {
  const t = useBusinessText(messages);
  if (!props.enterprise || !props.sessionKey) return <section className={styles.empty} role="status">{t("请先选择已授权企业并确认当前会话。")}</section>;
  if (!props.permissions.view) return <section className={styles.error} role="alert">{t("当前没有企业资料访问权限。")}</section>;
  const key = contextKey(props.sessionKey, props.enterprise.id, [props.permissions.view, props.permissions.operate, props.permissions.manage, props.permissions.query]);
  return <LakehouseSession key={key} {...props} />;
}
