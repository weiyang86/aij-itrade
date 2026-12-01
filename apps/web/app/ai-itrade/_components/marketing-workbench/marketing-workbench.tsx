"use client";

import {
  changeMarketingDraft, MARKETING_OPTIONS, MARKETING_STEPS, marketingModel,
  requestMarketingStep, saveMarketingTask, selectMarketingEnterprise, selectMarketingVersion, SERVICE_UNAVAILABLE,
} from "./model";
import type { MarketingDraft, MarketingStep, MarketingWorkbenchProps } from "./types";
import styles from "./marketing-workbench.module.css";

type MultipleField = "markets" | "countries" | "languages";
const multipleLabels: Record<MultipleField, string> = { markets: "目标市场", countries: "目标国家", languages: "内容语言" };

function Choices({ field, props }: { field: MultipleField; props: MarketingWorkbenchProps }) {
  const model = marketingModel(props);
  const values = props.draft[field];
  const change = (value: string, checked: boolean) => changeMarketingDraft(props, {
    [field]: checked ? [...values, value] : values.filter(item => item !== value),
  });
  return <fieldset className={styles.choiceField} disabled={!model.canEdit} aria-invalid={!!model.errors[field]}>
    <legend>{multipleLabels[field]}</legend>
    <div className={styles.chips}>
      {values.map(value => <span key={value} className={styles.chip}>{value}<button type="button"
        aria-label={`移除${multipleLabels[field]}：${value}`} onClick={() => change(value, false)}>×</button></span>)}
      {!values.length && <span className={styles.muted}>尚未选择</span>}
    </div>
    <details className={styles.choices}>
      <summary>选择{multipleLabels[field]}</summary>
      <div className={styles.options}>{MARKETING_OPTIONS[field].map(value => <label key={value}>
        <input type="checkbox" checked={values.includes(value)} onChange={event => change(value, event.currentTarget.checked)} />{value}
      </label>)}</div>
    </details>
    {field === "languages" && <small className={styles.muted}>列表首项为主要语言；移除后重新勾选可调整顺序。</small>}
    {model.errors[field] && <small className={styles.error}>{model.errors[field]}</small>}
  </fieldset>;
}

function InputSummary({ draft, enterpriseName }: { draft: MarketingDraft; enterpriseName: string }) {
  const rows = [["企业", enterpriseName], ["主打产品", draft.product], ["目标市场", draft.markets.join("、")],
    ["目标国家", draft.countries.join("、")], ["内容语言", draft.languages.join("、")], ["营销目标", draft.goal]];
  return <dl className={styles.summary}>{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || "待填写"}</dd></div>)}</dl>;
}

function VersionContent({ props }: { props: MarketingWorkbenchProps }) {
  const model = marketingModel(props);
  const expected = props.step === 2 ? "plan" : "content";
  if (!model.version) return <div className={styles.empty}>
    <strong>{props.step === 2 ? "暂无市场方案" : "暂无营销内容"}</strong>
    <p>尚无可查看的版本。服务接入后，生成结果会显示在这里。</p>
  </div>;
  return <>
    {!model.versionMatchesDraft && <p className={styles.notice} role="status">当前输入与此版本不同。以下为历史快照，不能代表当前输入的生成结果。</p>}
    {model.version.kind !== expected && <p className={styles.notice}>当前选择为{model.version.kind === "plan" ? "市场方案" : "营销内容"}版本，请在右侧选择{expected === "plan" ? "方案" : "内容"}版本。</p>}
    <article className={styles.versionBody} aria-label="版本内容">
      <div className={styles.versionTag}>版本 {model.version.number} · {model.version.kind === "plan" ? "市场方案" : "营销内容"}</div>
      <h3>{model.version.title}</h3><p>{model.version.body}</p>
    </article>
    <details className={styles.snapshot}><summary>查看该版本的输入快照</summary>
      <InputSummary draft={model.version.input} enterpriseName={model.enterprise!.name} />
    </details>
  </>;
}

/** Controlled presentation only. The client host owns every draft and selection. */
export function MarketingWorkbench(props: MarketingWorkbenchProps) {
  const model = marketingModel(props);
  const heading = <header className={styles.heading}><div><h1>AI 数字营销</h1>
    <p>基于企业和产品信息，生成市场洞察与营销内容，获取全球客户线索</p></div></header>;
  if (props.status !== "ready") return <section className={styles.workbench} aria-label="AI 数字营销" aria-busy={props.status === "loading"}>
    {heading}<div className={styles.state} role={props.status === "error" ? "alert" : "status"}>
      <h2>{props.status === "loading" ? "正在加载营销工作台" : "营销工作台加载失败"}</h2>
      <p>{props.status === "loading" ? "正在确认企业授权，请稍候。" : props.errorMessage || "无法读取企业授权，请重试。"}</p>
      {props.status === "error" && props.onRetry && <button type="button" className={styles.secondary} onClick={props.onRetry}>重试</button>}
    </div></section>;
  if (!props.enterprises.length) return <section className={styles.workbench} aria-label="AI 数字营销">
    {heading}<div className={styles.state} role="status"><h2>暂无已授权企业</h2><p>请联系项目管理员关联企业或开通企业授权。</p></div>
  </section>;

  return <section className={styles.workbench} aria-label="AI 数字营销">
    {heading}
    <label className={styles.enterprisePicker}>当前企业<select value={model.enterprise?.id ?? ""}
      disabled={!!props.readOnly || !props.onDraftChange} aria-invalid={!!model.errors.enterpriseId}
      onChange={event => selectMarketingEnterprise(props, event.currentTarget.value)}>
      <option value="" disabled>请选择已授权企业</option>
      {props.enterprises.map(item => <option key={item.id} value={item.id}>{item.name}{item.canEdit ? "" : "（只读）"}</option>)}
    </select></label>
    {!model.canView ? <div className={styles.state} role="alert"><h2>请选择已授权企业</h2><p>当前企业不可访问，选择授权企业后继续。</p></div> : <>
      <nav aria-label="营销步骤"><ol className={styles.stepper}>
        {MARKETING_STEPS.map(([label, description], index) => {
          const step = (index + 1) as MarketingStep;
          return <li key={label}><button type="button" aria-current={step === props.step ? "step" : undefined}
            disabled={!props.onStepChange || (step > props.step && !model.valid)} onClick={() => requestMarketingStep(props, step)}>
            <span className={styles.stepNumber}>{step}</span><span><strong>{label}</strong><small>{description}</small></span>
          </button></li>;
        })}
      </ol></nav>
      {!model.canEdit && <p className={styles.notice} role="status">当前工作台为只读，可查看任务与版本，不能修改输入。</p>}
      <div className={styles.stageHeading}><span className={styles.stageNumber}>{props.step}</span><div>
        <h2>{MARKETING_STEPS[props.step - 1][0]}</h2><p>{MARKETING_STEPS[props.step - 1][1]}</p>
      </div></div>
      <div className={styles.layout}>
        <div className={styles.main}>
          <section className={styles.card} aria-label={MARKETING_STEPS[props.step - 1][1]}>
            <h3 className={styles.cardTitle}>{["企业与产品信息", "AI 市场洞察与内容建议", "营销内容预览", "发布活动"][props.step - 1]}</h3>
            {props.step === 1 ? <form className={styles.form} onSubmit={event => event.preventDefault()}>
              <label className={styles.field}><span>企业名称</span><input value={model.enterprise!.name} readOnly /></label>
              <label className={styles.field}><span>主打产品</span><input value={props.draft.product} maxLength={70} required
                disabled={!model.canEdit} aria-invalid={!!model.errors.product} placeholder="请输入主打产品"
                onChange={event => changeMarketingDraft(props, { product: event.currentTarget.value })} />
                {model.errors.product && <small className={styles.error}>{model.errors.product}</small>}
              </label>
              {(["markets", "countries", "languages"] as const).map(field => <Choices key={field} field={field} props={props} />)}
              <label className={styles.field}><span>营销目标</span><select value={(MARKETING_OPTIONS.goals as readonly string[]).includes(props.draft.goal) ? props.draft.goal : ""}
                disabled={!model.canEdit} required aria-invalid={!!model.errors.goal}
                onChange={event => changeMarketingDraft(props, { goal: event.currentTarget.value })}>
                <option value="" disabled>请选择营销目标</option>{MARKETING_OPTIONS.goals.map(goal => <option key={goal}>{goal}</option>)}
              </select>{model.errors.goal && <small className={styles.error}>{model.errors.goal}</small>}</label>
            </form> : props.step === 2 && props.planStage ? props.planStage : props.step === 3 && props.contentStage ? props.contentStage : props.step === 4 ? <div className={styles.empty}><strong>活动尚未发布</strong>
              <p>发布服务与审核流程尚未接入，当前没有活动链接或获客记录。</p></div> : <VersionContent props={props} />}
          </section>
          <p className={styles.serviceNotice} role="note">{props.persistence
            ? props.planStage ? "任务输入和步骤保存到服务器；第二步读取准确资料版本生成方案，人工审阅后另存新版本。营销文案见下方；活动与线索从原业务入口操作，图像服务未接入。"
              : props.copyGenerationAvailable ? "任务输入和当前步骤可保存到服务器。营销文案在下方生成与审阅；市场方案、发布、线索和图像服务尚未接入。"
              : "任务输入和当前步骤可保存到服务器。方案、内容生成、发布、线索和图像服务尚未接入。"
            : SERVICE_UNAVAILABLE}</p>
          <div className={styles.actions} aria-label="营销操作">
            <button type="button" className={styles.secondary} disabled={props.step === 1 || !props.onStepChange}
              onClick={() => requestMarketingStep(props, (props.step - 1) as MarketingStep)}>上一步</button>
            {(props.step === 1 || props.persistence) && <button type="button" className={styles.secondary}
              disabled={!props.persistence || props.persistence.saving || !model.canEdit || !model.valid}
              title={props.persistence ? "保存当前输入与步骤到服务器" : SERVICE_UNAVAILABLE}
              onClick={props.persistence ? () => saveMarketingTask(props) : undefined}>{props.persistence?.saving ? "正在保存…" : "保存任务"}</button>}
            <button type="button" className={styles.primary}
              disabled={!model.valid || (props.step === 1 ? !props.onOpenPlan : props.step === 2 ? !props.onOpenContent : true)}
              onClick={props.step === 1 ? props.onOpenPlan : props.step === 2 ? props.onOpenContent : undefined}
              title={props.step === 1 && props.onOpenPlan ? "进入真实方案步骤；选择来源并确认后才执行模型" : props.step === 2 && props.onOpenContent ? "进入准确保存方案的文案步骤，确认生成后才执行模型" : SERVICE_UNAVAILABLE}>
              {props.step === 1 ? props.onOpenPlan ? "进入方案步骤" : "生成方案" : props.step === 2 && props.onOpenContent ? "进入方案文案步骤" : props.step === 2 ? "生成内容" : props.step === 3 ? "重新生成内容" : "发布活动"}</button>
            {props.step < 4 && <button type="button" className={styles.secondary} disabled={!model.valid || !props.onStepChange}
              onClick={() => requestMarketingStep(props, (props.step + 1) as MarketingStep)}>下一步</button>}
          </div>
          <p className={styles.navigationHint} role="status">{model.valid ? "步骤切换仅查看各阶段，不会保存、生成或发布。" : "请先完成企业、产品、市场、国家、语言和目标，再进入下一步。"}</p>
        </div>
        <aside className={styles.aside} aria-label="营销任务详情">
          <section className={styles.card}><h3 className={styles.cardTitle}>本次营销任务</h3>
            <dl className={styles.summary}><div><dt>任务编号</dt><dd>{model.task?.id || "未保存"}</dd></div>
              <div><dt>状态</dt><dd>{model.task ? props.persistence?.revision ? `已保存版本 ${props.persistence.revision}` : "宿主载入任务" : "未保存草稿"}</dd></div>
              <div><dt>生成版本</dt><dd>{props.planStage || props.copyGenerationAvailable ? "见对应方案或文案的真实版本记录" : model.versions.length}</dd></div></dl>
          </section>
          <section className={styles.card}><h3 className={styles.cardTitle}>输入信息</h3>
            <InputSummary draft={props.draft} enterpriseName={model.enterprise!.name} />
          </section>
          <section className={styles.card}><h3 className={styles.cardTitle}>版本记录</h3>
            {props.planStage && props.step === 2 ? <p className={styles.muted}>方案历史与选定版本见本步骤的真实方案记录。</p>
              : props.copyGenerationAvailable ? <p className={styles.muted}>文案生成和保存版本见下方的真实文案记录。</p>
              : model.versions.length ? <ol className={styles.versions}>{model.versions.map(version => <li key={version.id}>
              <button type="button" disabled={!props.onVersionChange} aria-pressed={version.id === props.selectedVersionId}
                onClick={() => selectMarketingVersion(props, version.id)}><strong>版本 {version.number} · {version.kind === "plan" ? "市场方案" : "营销内容"}</strong>
                <span>{version.title}</span><small>{version.createdAt}</small></button>
            </li>)}</ol> : <p className={styles.muted}>暂无版本记录。</p>}
          </section>
        </aside>
      </div>
    </>}
  </section>;
}
