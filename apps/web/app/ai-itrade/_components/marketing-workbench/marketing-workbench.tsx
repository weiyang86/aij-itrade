"use client";

import { useBusinessText } from "../business-locale/context";
import { messages } from "./messages";

import {
  changeMarketingDraft, MARKETING_OPTIONS, MARKETING_STEPS, marketingModel,
  requestMarketingStep, saveMarketingTask, selectMarketingEnterprise, selectMarketingVersion, SERVICE_UNAVAILABLE,
} from "./model";
import type { MarketingDraft, MarketingStep, MarketingWorkbenchProps } from "./types";
import styles from "./marketing-workbench.module.css";
import { MarketingFlowHeading } from "../marketing-experience/flow-heading";

type MultipleField = "markets" | "countries" | "languages";
const multipleLabels: Record<MultipleField, string> = { markets: "目标市场", countries: "目标国家", languages: "内容语言" };

function Choices({ field, props }: { field: MultipleField; props: MarketingWorkbenchProps }) {
  const t = useBusinessText(messages);
  const model = marketingModel(props);
  const values = props.draft[field];
  const change = (value: string, checked: boolean) => changeMarketingDraft(props, {
    [field]: checked ? [...values, value] : values.filter(item => item !== value),
  });
  return <fieldset className={styles.choiceField} disabled={!model.canEdit} aria-invalid={!!model.errors[field]}>
    <legend>{t(multipleLabels[field])}</legend>
    <div className={styles.chips}>
      {values.map(value => <span key={value} className={styles.chip}>{t(value)}<button type="button"
        aria-label={t("移除{value1}：{value2}", { value1: t(multipleLabels[field]), value2: value })} onClick={() => change(value, false)}>×</button></span>)}
      {!values.length && <span className={styles.muted}>{t("尚未选择")}</span>}
    </div>
    <details className={styles.choices}>
      <summary>{t("选择{value1}", { value1: t(multipleLabels[field]) })}</summary>
      <div className={styles.options}>{MARKETING_OPTIONS[field].map(value => <label key={value}>
        <input type="checkbox" checked={values.includes(value)} onChange={event => change(value, event.currentTarget.checked)} />{t(value)}
      </label>)}</div>
    </details>
    {field === "languages" && <small className={styles.muted}>{t("列表首项为主要语言；移除后重新勾选可调整顺序。")}</small>}
    {model.errors[field] && <small className={styles.error}>{t(model.errors[field])}</small>}
  </fieldset>;
}

function InputSummary({ draft, enterpriseName }: { draft: MarketingDraft; enterpriseName: string }) {
  const t = useBusinessText(messages);
  const rows = [["企业", enterpriseName], ["主打产品", draft.product], ["目标市场", draft.markets.join("、")],
    ["目标国家", draft.countries.join("、")], ["内容语言", draft.languages.join("、")], ["营销目标", draft.goal]];
  return <dl className={styles.summary}>{rows.map(([label, value]) => <div key={label}><dt>{t(label)}</dt><dd>{value || t("待填写")}</dd></div>)}</dl>;
}

function VersionContent({ props }: { props: MarketingWorkbenchProps }) {
  const t = useBusinessText(messages);
  const model = marketingModel(props);
  const expected = props.step === 2 ? "plan" : "content";
  if (!model.version) return <div className={styles.empty}>
    <strong>{props.step === 2 ? t("暂无市场方案") : t("暂无营销内容")}</strong>
    <p>{t("尚无可查看的版本。服务接入后，生成结果会显示在这里。")}</p>
  </div>;
  return <>
    {!model.versionMatchesDraft && <p className={styles.notice} role="status">{t("当前输入与此版本不同。以下为历史快照，不能代表当前输入的生成结果。")}</p>}
    {model.version.kind !== expected && <p className={styles.notice}>{t("当前选择为{value1}版本，请在右侧选择{value2}版本。", { value1: model.version.kind === "plan" ? t("市场方案") : t("营销内容"), value2: expected === "plan" ? t("方案") : t("内容") })}</p>}
    <article className={styles.versionBody} aria-label={t("版本内容")}>
      <div className={styles.versionTag}>{t("版本 {value1} · {value2}", { value1: model.version.number, value2: model.version.kind === "plan" ? t("市场方案") : t("营销内容") })}</div>
      <h3>{model.version.title}</h3><p>{model.version.body}</p>
    </article>
    <details className={styles.snapshot}><summary>{t("查看该版本的输入快照")}</summary>
      <InputSummary draft={model.version.input} enterpriseName={model.enterprise!.name} />
    </details>
  </>;
}

/** Controlled presentation only. The client host owns every draft and selection. */
export function MarketingWorkbench(props: MarketingWorkbenchProps) {
  const t = useBusinessText(messages);
  const model = marketingModel(props);
  const hasPublicationStage = !!model.task && props.publicationStage != null && props.publicationStage !== false;
  const showContinuation = props.step !== 2 || props.planReviewActive !== false;
  const generationReason = !props.persistence && !props.planStage && !props.contentStage && !props.onOpenPlan && !props.onOpenContent ? SERVICE_UNAVAILABLE
    : !model.valid ? "请先填写完整的企业、产品、市场、国家、语言和营销目标，并保存任务。"
    : props.step === 1 ? props.onOpenPlan ? "" : props.actionReasons?.plan || "请先保存任务，当前操作结束后才能进入方案步骤。"
      : props.onOpenContent ? "" : props.actionReasons?.content || "请在本步骤选择一份已保存、与当前任务版本一致的方案，再进入文案生成。";
  const heading = <header className={styles.heading}><div><h1>{t("AI 数字营销")}</h1>
    <p>{t("聊清营销想法，带走文案与海报，或一页可发布的产品落地页。")}</p></div></header>;
  if (props.status !== "ready") return <section className={styles.workbench} aria-label={t("AI 数字营销")} aria-busy={props.status === "loading"}>
    {heading}<div className={styles.state} role={props.status === "error" ? "alert" : "status"}>
      <h2>{props.status === "loading" ? t("正在加载营销工作台") : t("营销工作台加载失败")}</h2>
      <p>{props.status === "loading" ? t("正在确认企业授权，请稍候。") : t(props.errorMessage ?? "") || t("无法读取企业授权，请重试。")}</p>
      {props.status === "error" && props.onRetry && <button type="button" className={styles.secondary} onClick={props.onRetry}>{t("重试")}</button>}
    </div></section>;
  if (!props.enterprises.length) return <section className={styles.workbench} aria-label={t("AI 数字营销")}>
    {heading}<div className={styles.state} role="status"><h2>{t("暂无已授权企业")}</h2><p>{t("请联系项目管理员关联企业或开通企业授权。")}</p></div>
  </section>;

  return <section className={styles.workbench} aria-label={t("AI 数字营销")}>
    {heading}
    {(props.enterprises.length > 1 || !model.enterprise) && <label className={styles.enterprisePicker}>{t("当前企业")}<select value={model.enterprise?.id ?? ""}
      disabled={!!props.readOnly || !props.onDraftChange} aria-invalid={!!model.errors.enterpriseId}
      onChange={event => selectMarketingEnterprise(props, event.currentTarget.value)}>
      <option value="" disabled>{t("请选择已授权企业")}</option>
      {props.enterprises.map(item => <option key={item.id} value={item.id}>{item.name}{item.canEdit ? "" : t("（只读）")}</option>)}
    </select></label>}
    {!model.canView ? <div className={styles.state} role="alert"><h2>{t("请选择已授权企业")}</h2><p>{t("当前企业不可访问，选择授权企业后继续。")}</p></div> : <>
      <nav aria-label={t("营销步骤")}><ol className={styles.stepper}>
        {MARKETING_STEPS.map(([label, description], index) => {
          const step = (index + 1) as MarketingStep;
          return <li key={label}><button type="button" aria-current={step === props.step ? "step" : undefined}
            disabled={!props.onStepChange || (step > props.step && !model.valid)} onClick={() => requestMarketingStep(props, step)}>
            <span className={styles.stepNumber}>{step}</span><span><strong>{t(label)}</strong><small>{t(description)}</small>
              {props.stepStatuses?.[index] && <span className={styles.stepStatus}>{t(props.stepStatuses[index])}</span>}</span>
          </button></li>;
        })}
      </ol></nav>
      {props.journey}
      {!model.canEdit && <p className={styles.notice} role="status">{t("当前工作台为只读，可查看任务与版本，不能修改输入。")}</p>}
      <div className={styles.stageHeading} data-marketing-stage-heading tabIndex={-1}><span className={styles.stageNumber}>{props.step}</span><div>
        <h2>{t(MARKETING_STEPS[props.step - 1][0])}</h2><p>{t(MARKETING_STEPS[props.step - 1][1])}</p>
      </div></div>
      <div className={`${styles.layout} ${props.step > 1 ? styles.focusedLayout : ""}`}>
        <div className={styles.main}>
          <section className={props.step === 1 || (props.step === 2 && !props.planStage) || (props.step === 3 && !props.contentStage) || (props.step === 4 && !hasPublicationStage) ? styles.card : styles.stageContent}
            aria-label={t(MARKETING_STEPS[props.step - 1][1])}>
            {props.step === 1 && <MarketingFlowHeading number="1.1" title={t("填写企业与产品信息")} description={t("选好产品、目标市场和语言，再明确本次营销目标。")} />}
            {props.step === 1 ? <form className={styles.form} onSubmit={event => event.preventDefault()}>
              <label className={styles.field}><span>{t("企业名称")}</span><input value={model.enterprise!.name} readOnly /></label>
              <label className={styles.field}><span>{t("主打产品")}</span><input value={props.draft.product} maxLength={70} required
                disabled={!model.canEdit} aria-invalid={!!model.errors.product} placeholder={t("请输入主打产品")}
                onChange={event => changeMarketingDraft(props, { product: event.currentTarget.value })} />
                {model.errors.product && <small className={styles.error}>{t(model.errors.product)}</small>}
              </label>
              {(["markets", "countries", "languages"] as const).map(field => <Choices key={field} field={field} props={props} />)}
              <label className={styles.field}><span>{t("营销目标")}</span><select value={(MARKETING_OPTIONS.goals as readonly string[]).includes(props.draft.goal) ? props.draft.goal : ""}
                disabled={!model.canEdit} required aria-invalid={!!model.errors.goal}
                onChange={event => changeMarketingDraft(props, { goal: event.currentTarget.value })}>
                <option value="" disabled>{t("请选择营销目标")}</option>{MARKETING_OPTIONS.goals.map(goal => <option key={goal} value={goal}>{t(goal)}</option>)}
              </select>{model.errors.goal && <small className={styles.error}>{t(model.errors.goal)}</small>}</label>
            </form> : null}
            {/* Keep the original controllers mounted: viewing another step must not discard selection or edits. */}
            <div className={styles.retainedStage} hidden={props.step !== 2}>{props.planStage || (props.step === 2 && <VersionContent props={props} />)}</div>
            <div className={styles.retainedStage} hidden={props.step !== 3}>{props.contentStage || (props.step === 3 && <VersionContent props={props} />)}</div>
            {props.step === 4 && (hasPublicationStage ? props.publicationStage : <div className={styles.empty}>
              <strong>{model.task ? t("从活动入口继续发布与获客") : t("先保存营销任务")}</strong>
              <p>{model.task ? t("回到成果预览下载内容，或从活动入口发布当前任务的成果。") : t("保存任务并生成成果后，选择合适的渠道发布。")}</p>
              <p>{t("发布状态与可用操作以活动工作区的真实记录和当前权限为准。")}</p>
            </div>)}
          </section>
          {!props.persistence && <p className={styles.serviceNotice} role="note">{t(SERVICE_UNAVAILABLE)}</p>}
          <section className={styles.stageFooter} aria-label={t("营销操作")} data-marketing-location="save-task" hidden={!showContinuation}>
            {props.step === 1 && <><MarketingFlowHeading number="1.2" title={t("保存信息，继续补充需求")} description={t("先保存本次输入，再进入对话整理简报。")} />
              <div className={styles.saveAction}><button type="button" className={styles.primary}
                disabled={!props.persistence || props.persistence.saving || !model.canEdit || !model.valid}
                title={props.persistence ? t("保存营销内容；仅切换步骤不会创建新版本") : t(SERVICE_UNAVAILABLE ?? "")}
                onClick={props.persistence ? () => saveMarketingTask(props) : undefined}>{props.persistence?.saving ? t("正在保存…") : t("保存任务")}</button>
                {props.actionReasons?.save && <p className={styles.navigationHint} role="status">{t(props.actionReasons.save)}</p>}
              </div></>}
            {props.step === 2 && props.planStage && <p className={styles.navigationHint}>{t("确认上方已保存方案后，继续查看成果；有修改时先保存方案。")}</p>}
            {props.step === 3 && props.contentStage && <p className={styles.navigationHint}>{t("核对并下载上方成果后，继续查看各渠道的文案与配图。")}</p>}
          <div className={styles.continueActions}>
            <button type="button" className={styles.secondary} disabled={props.step === 1 || !props.onStepChange}
              onClick={() => requestMarketingStep(props, (props.step - 1) as MarketingStep)}>{t("上一步")}</button>
            {props.step > 1 && props.persistence && <button type="button" className={styles.quiet}
              disabled={!props.persistence || props.persistence.saving || !model.canEdit || !model.valid}
              title={props.persistence ? t("保存营销内容；仅切换步骤不会创建新版本") : t(SERVICE_UNAVAILABLE ?? "")}
              onClick={props.persistence ? () => saveMarketingTask(props) : undefined}>{props.persistence?.saving ? t("正在保存…") : t("保存任务")}</button>}
            {props.step < 3 && <button type="button" className={props.step === 1 ? styles.secondary : styles.primary}
              aria-describedby={generationReason ? "marketing-generation-reason" : undefined}
              disabled={!model.valid || (props.step === 1 ? !props.onOpenPlan : props.step === 2 ? !props.onOpenContent : true)}
              onClick={props.step === 1 ? props.onOpenPlan : props.step === 2 ? props.onOpenContent : undefined}
              title={t(generationReason ?? "") || (props.step === 1 && props.planStage ? props.onOpenPlan ? t("进入方案步骤；选择来源并确认后才执行模型") : t("先保存任务并完成当前操作，再进入方案步骤")
                : props.step === 2 && props.contentStage ? props.onOpenContent ? t("进入保存方案的文案步骤，确认生成后才执行模型") : t("先选择已保存的方案版本并完成当前操作，再进入文案步骤") : t(SERVICE_UNAVAILABLE ?? ""))}>
              {props.step === 1 ? props.planStage || props.onOpenPlan ? t("进入对话定方案") : t("生成方案") : props.contentStage || props.onOpenContent ? t("下一步：成果预览") : t("生成内容")}</button>}
            {props.step === 3 && !props.contentStage && <button type="button" className={styles.primary} disabled title={t(SERVICE_UNAVAILABLE)}>{t("重新生成内容")}</button>}
            {props.step < 4 && !(props.step === 1 && (props.planStage || props.onOpenPlan) || props.step === 2 && (props.planStage || props.onOpenContent)) && <button type="button"
              className={props.step === 3 ? styles.primary : styles.secondary} disabled={!model.valid || !props.onStepChange}
              onClick={() => requestMarketingStep(props, (props.step + 1) as MarketingStep)}>{props.step === 3 && props.contentStage ? t("渠道与部署建议") : t("下一步")}</button>}
          </div></section>
          {showContinuation && props.step < 3 && t(generationReason ?? "") && <p id="marketing-generation-reason" className={styles.notice} role="status"><strong>{t("暂时无法继续：")}</strong>{t(generationReason)}</p>}
          {props.step > 1 && props.actionReasons?.save && <p className={styles.navigationHint} role="status">{t("保存任务：{value1}", { value1: props.actionReasons.save })}</p>}
          <p className={styles.navigationHint} role="status">{model.valid ? t("步骤切换仅查看各阶段，不会保存、生成或发布。") : t("请先完成企业、产品、市场、国家、语言和目标，再进入下一步。")}</p>
        </div>
        <aside className={styles.aside} aria-label={t("营销任务详情")}>
          <details className={styles.contextDisclosure} open={props.step === 1}><summary>{t("查看任务与输入信息")}</summary>
          <section className={styles.card}><h3 className={styles.cardTitle}>{t("本次营销任务")}</h3>
            <dl className={styles.summary}><div><dt>{t("产品")}</dt><dd>{props.draft.product || t("待填写")}</dd></div>
              <div><dt>{t("状态")}</dt><dd>{model.task ? props.persistence?.revision ? t("已保存版本 {value1}", { value1: props.persistence.revision }) : t("宿主载入任务") : t("未保存草稿")}</dd></div>
              <div><dt>{t("当前步骤")}</dt><dd>{t(MARKETING_STEPS[props.step - 1][0])}</dd></div></dl>
          </section>
          <section className={styles.card}><h3 className={styles.cardTitle}>{t("输入信息")}</h3>
            <InputSummary draft={props.draft} enterpriseName={model.enterprise!.name} />
          </section>
          <section className={styles.card}><h3 className={styles.cardTitle}>{props.planStage || props.copyGenerationAvailable ? t("来源与版本") : t("版本记录")}</h3>
            {props.planStage || props.contentStage ? <p className={styles.muted}>{props.step === 2 ? t("选择 1–3 份已保存资料生成方案；资料版本和引用在方案中核对。")
              : props.step === 3 ? t("文案使用选定的已保存方案版本；结果的来源和版本可在编辑区展开核对。")
                : props.step === 4 ? t("下载内容后前往渠道账号发布；落地页公开链接以活动发布结果为准。")
                  : t("保存输入后，选择资料生成方案，再用保存方案生成文案。")}</p>
              : props.copyGenerationAvailable ? <p className={styles.muted}>{t("展开“独立文案与历史版本”可查看生成记录、审阅与导出。")}</p>
              : model.versions.length ? <ol className={styles.versions}>{model.versions.map(version => <li key={version.id}>
              <button type="button" disabled={!props.onVersionChange} aria-pressed={version.id === props.selectedVersionId}
                onClick={() => selectMarketingVersion(props, version.id)}><strong>{t("版本 {value1} · {value2}", { value1: version.number, value2: version.kind === "plan" ? t("市场方案") : t("营销内容") })}</strong>
                <span>{version.title}</span><small>{version.createdAt}</small></button>
            </li>)}</ol> : <p className={styles.muted}>{t("暂无版本记录。")}</p>}
          </section>
          </details>
        </aside>
      </div>
    </>}
  </section>;
}
