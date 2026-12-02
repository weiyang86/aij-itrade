"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import type { CampaignApi, CampaignSource, CampaignTemplate } from "./campaign-api";
import { campaignSourceKey, createCampaignController, type CampaignController, type CampaignState } from "./campaign-state";
import styles from "./campaign-workbench.module.css";

export type CampaignWorkbenchProps = {
  api: CampaignApi; identityKey: string;
  enterprise: { id: string; name: string } | null;
  permissions: { view: boolean; operate: boolean };
  /** Only host-authorized task + successful saved result versions. Never local mock output. */
  sources: readonly CampaignSource[];
  sourceStatus?: "loading" | "ready" | "error";
  initialCampaignId?: string;
  onSelectedCampaign?: (id: string | null) => void;
};
const labels = { heading: "标题", body: "正文", ctaText: "行动文案" } as const;
const limits = { heading: 160, body: 20000, ctaText: 80 } as const;

/** Fixed React text layout: no HTML parser, URL/link fields, styles or executable template input. */
export function PrivateCampaignTemplate({ template, synthetic }: { template: CampaignTemplate; synthetic: boolean }) {
  return <article className={styles.preview} aria-label="私有标准模板">
    <p className={styles.eyebrow}>私有标准模板 · {synthetic ? "合成数据" : "业务数据"}</p>
    <h3>{template.heading || "待填写标题"}</h3><p className={styles.body}>{template.body || "待填写正文"}</p>
    <span className={styles.cta}>{template.ctaText || "待填写行动文案"}</span>
    <small>仅供授权用户查看；行动文案没有外链或提交动作。</small>
  </article>;
}

export function CampaignWorkbenchView({ props, state: s, controller: c }: { props: CampaignWorkbenchProps; state: CampaignState; controller: CampaignController }) {
  const canEdit = props.permissions.view && props.permissions.operate && !s.pending && !s.uncertain && s.historyRevision === null;
  const history = s.versions?.items.find(v => v.revision === s.historyRevision);
  const selectedSource = props.sources.find(source => campaignSourceKey(source) === s.sourceKey);
  const display = history?.template ?? s.editor;
  const saveReason = !props.permissions.operate ? "当前账号只有查看权限，无法保存活动。" : s.pending ? "当前操作正在处理，请稍候。"
    : s.historyRevision !== null ? "正在查看历史版本，请返回当前版本后编辑。" : s.conflict ? "活动版本已变化，请先重读服务器版本并核对输入。"
      : !s.detail && !selectedSource && !s.uncertain ? "请先到“选择文案”加入一份保存版本，再在此选择文案来源。"
        : s.detail && !s.dirty ? "修改标题、正文或行动文案后，才能保存新版本。" : "";
  return <section className={styles.workbench} aria-label="活动草稿版本管理" aria-busy={!!s.pending}>
    <header className={styles.header}><div><p className={styles.eyebrow}>AI 数字营销 / 草稿</p><h2>活动草稿版本管理</h2>
      <p>{props.enterprise?.name ?? "未选择企业"} · 保存准确版本后，前往独立审核与发布。</p></div><span className={styles.badge}>活动草稿</span></header>
    {!props.enterprise || !props.permissions.view ? <p role="status">请选择有权查看的企业。</p> : <>
      {s.error && <p className={styles.error} role="alert">{s.error}</p>}
      {s.notice && <p className={styles.notice} role="status">{s.notice}</p>}
      {!props.permissions.operate && <p className={styles.notice}>当前为只读，可查看草稿与历史，未保存输入暂时保留。</p>}
      <div className={styles.layout}>
        <aside className={styles.card} aria-label="活动列表"><div className={styles.row}><h3>服务器草稿</h3>
          <button type="button" disabled={!!s.pending} onClick={() => void c.list()}>刷新列表</button></div>
          {!s.loaded && <p role="status">{s.pending ? "正在加载活动…" : "列表尚未加载，请重试。"}</p>}
          {s.loaded && !s.page.items.length && <p>暂无活动草稿。选择已保存结果版本后创建。</p>}
          <ul className={styles.list}>{s.page.items.map(item => <li key={item.id}><button type="button"
            disabled={!!s.pending || s.dirty || s.uncertain} aria-pressed={s.detail?.campaign.id === item.id} onClick={() => void c.open(item.id)}>
            <strong>{item.heading}</strong><small>草稿 v{item.revision} · {item.synthetic ? "合成数据" : "业务数据"}</small>
            <small>{item.id}</small></button></li>)}</ul>
          <div className={styles.row}><button type="button" disabled={!!s.pending || s.page.page <= 1} onClick={() => void c.list(s.page.page - 1)}>上一页</button>
            <span>第 {s.page.page} 页 · {s.page.total} 条</span><button type="button" disabled={!!s.pending || s.page.page * 20 >= s.page.total} onClick={() => void c.list(s.page.page + 1)}>下一页</button></div>
        </aside>
        <div className={styles.main}>
          <section className={styles.card} aria-label="活动草稿编辑"><div className={styles.row}><h3>{s.detail ? `活动版本 ${s.detail.campaign.revision}` : "创建活动草稿"}</h3>
            <button type="button" disabled={!canEdit || s.dirty || !props.sources.length} onClick={() => c.newDraft()}>新建草稿</button></div>
            <label className={styles.field}>已保存的文案结果版本<select value={s.sourceKey} disabled={!canEdit || !!s.detail || props.sourceStatus === "loading"}
              onChange={e => c.selectSource(e.currentTarget.value)}><option value="" disabled>请选择源任务与结果版本</option>
              {props.sources.map(source => <option key={campaignSourceKey(source)} value={campaignSourceKey(source)}>{source.label} · 结果 v{source.resultRevision}{source.synthetic ? " · 合成数据" : ""}</option>)}</select></label>
            {props.sourceStatus === "loading" && <p role="status">正在读取授权任务与已保存结果…</p>}
            {props.sourceStatus === "error" && <p role="alert">源结果读取失败，请在宿主重新载入；活动历史仍可查看。</p>}
            {!props.sources.length && props.sourceStatus !== "loading" && <p>暂无可用于新建的已保存成功结果，请先在营销任务中保存文案。</p>}
            {s.detail && <details><summary>来源与版本信息</summary><dl className={styles.metadata}><div><dt>活动编号</dt><dd>{s.detail.campaign.id}</dd></div>
              <div><dt>源任务 / 输入版本</dt><dd>{s.detail.campaign.taskId} / v{s.detail.campaign.sourceTaskRevision}</dd></div>
              <div><dt>源生成 / 结果版本</dt><dd>{s.detail.campaign.generationId} / v{s.detail.campaign.resultRevision}</dd></div>
              <div><dt>数据标记</dt><dd>{s.detail.campaign.synthetic ? "示例数据" : "业务数据"}</dd></div></dl></details>}
            {s.historyRevision !== null && <p className={styles.notice}>正在查看不可变历史版本 {s.historyRevision}，编辑器保留当前输入。
              <button type="button" disabled={!!s.pending} onClick={() => c.selectVersion(null)}>返回当前版本</button></p>}
            <form onSubmit={e => { e.preventDefault(); void (s.detail ? c.save() : c.create()); }}>
              {(Object.keys(labels) as (keyof CampaignTemplate)[]).map(field => <label key={field} className={styles.field}>{labels[field]}
                {field === "body" ? <textarea value={s.editor[field]} disabled={!canEdit} maxLength={limits[field]} required rows={8} onChange={e => c.edit(field, e.currentTarget.value)} />
                  : <input value={s.editor[field]} disabled={!canEdit} maxLength={limits[field]} required onChange={e => c.edit(field, e.currentTarget.value)} />}</label>)}
              <div className={styles.actions}><button type="submit" className={styles.primary}
                disabled={!props.permissions.operate || !!s.pending || s.historyRevision !== null || s.conflict || (s.detail ? !s.dirty || s.detail.campaign.revision >= 1000 : (!selectedSource && !s.uncertain) || props.sourceStatus === "loading")}
              >{s.pending === "create" || s.pending === "save" ? "正在保存…" : s.detail ? "保存新版本" : s.uncertain ? "使用原请求重试创建" : "创建活动草稿"}</button>
                <button type="button" disabled={!s.detail || !!s.pending} onClick={() => void c.reload()}>重读服务器版本（保留输入）</button>
                </div>
            </form>
            {saveReason && <p role="status" className={styles.notice}>{saveReason}</p>}
            {s.dirty && <p role="status">有未保存输入；保存成功后可打开其他活动。</p>}
            {s.detail && <button type="button" disabled={!canEdit} onClick={() => c.copyToNewDraft()}>保留文案另建草稿</button>}
            {s.conflict && !s.detail && <button type="button" disabled={!canEdit} onClick={() => c.newRequest()}>以当前输入开始新请求</button>}
            {s.uncertain && <p role="status">创建结果尚未确认，已冻结原输入以便安全重试。</p>}
            <details className={styles.source}><summary>查看服务器源文案快照</summary><p>{s.detail?.sourceText ?? selectedSource?.text ?? "尚未选择源结果"}</p></details>
          </section>
          <details className={styles.card}><summary>预览活动页面</summary><PrivateCampaignTemplate template={display} synthetic={s.detail?.campaign.synthetic ?? selectedSource?.synthetic ?? false} /></details>
          <details className={styles.card}><summary>活动版本历史 · 查看与追溯</summary>
          <section className={styles.card} aria-label="活动版本历史"><div className={styles.row}><h3>版本历史</h3>
            <button type="button" disabled={!s.detail || !!s.pending} onClick={() => void c.history()}>读取历史</button></div>
            {!s.versions && <p>打开服务器活动后读取历史版本。</p>}
            <ul className={styles.list}>{s.versions?.items.map(version => <li key={version.revision}><button type="button"
              disabled={!!s.pending || s.dirty} aria-pressed={s.historyRevision === version.revision} onClick={() => c.selectVersion(version.revision)}>
              版本 {version.revision} · {version.template.heading}<small>{version.createdAt} · 操作者 {version.actorMemberId}</small></button></li>)}</ul>
            {s.versions && <div className={styles.row}><button type="button" disabled={!!s.pending || s.versions.page <= 1} onClick={() => void c.history(s.versions!.page - 1)}>较新版本</button>
              <span>共 {s.versions.total} 版</span><button type="button" disabled={!!s.pending || s.versions.page * 20 >= s.versions.total} onClick={() => void c.history(s.versions!.page + 1)}>较旧版本</button></div>}
          </section></details>
        </div>
      </div>
    </>}
  </section>;
}

function CampaignSession(props: CampaignWorkbenchProps & { enterprise: { id: string; name: string } }) {
  const [controller] = useState(() => createCampaignController({ api: props.api, enterpriseId: props.enterprise.id,
    sources: props.sources, canView: props.permissions.view, canOperate: props.permissions.operate }));
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  const onSelectedCampaign = props.onSelectedCampaign;
  useEffect(() => { onSelectedCampaign?.(state.detail?.campaign.id ?? null); }, [onSelectedCampaign, state.detail?.campaign.id]);
  useEffect(() => {
    let active = true;
    void controller.start().then(() => { if (active && props.initialCampaignId) void controller.open(props.initialCampaignId); });
    return () => { active = false; controller.dispose(); };
  }, [controller, props.initialCampaignId]);
  useEffect(() => { controller.setPermissions(props.permissions.view, props.permissions.operate); }, [controller, props.permissions.view, props.permissions.operate]);
  useEffect(() => { controller.setSources(props.sources); }, [controller, props.sources]);
  useEffect(() => { controller.setApi(props.api); }, [controller, props.api]);
  return <CampaignWorkbenchView props={props} state={state} controller={controller} />;
}

/** Identity and enterprise are reset boundaries; permission changes keep the same editor. */
export function CampaignWorkbench(props: CampaignWorkbenchProps) {
  if (!props.enterprise) return <section className={styles.workbench}><h2>活动草稿版本管理</h2><p>请选择已授权企业。</p></section>;
  return <CampaignSession key={JSON.stringify([props.identityKey, props.enterprise.id])} {...props} enterprise={props.enterprise} />;
}
