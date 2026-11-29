"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import type { PublicLeadApi } from "./types";
import { createPublicLeadController, type PublicLeadController, type PublicLeadState } from "./state";
import styles from "../campaign-workbench/campaign-workbench.module.css";
export type PublicLeadFormProps = { slug: string; api: PublicLeadApi };
const fields = [
  { name: "contactName", label: "联系人", max: 100, type: "text", autoComplete: "name", required: true },
  { name: "email", label: "邮箱", max: 254, type: "email", autoComplete: "email", required: true },
  { name: "company", label: "公司（可选）", max: 160, type: "text", autoComplete: "organization", required: false },
  { name: "phone", label: "联系电话（可选）", max: 40, type: "tel", autoComplete: "tel", required: false },
] as const;
export function PublicLeadFormView({ state: s, controller: c }: { state: PublicLeadState; controller: PublicLeadController }) {
  return <section className={styles.workbench} aria-label="活动联系表单" aria-busy={s.pending}>
    <h2>留下联系方式</h2><p>请填写联系人与邮箱，以便就本次活动联系您。</p>
    {s.error && <p className={styles.error} role="alert">{s.error}</p>}
    {s.received ? <p className={styles.notice} role="status">已收到您的信息。</p> : s.unavailable ? <p role="status">本活动当前无法接收新信息。</p> : <form onSubmit={e => { e.preventDefault(); void c.submit(); }}>
      {fields.map(field => <label className={styles.field} key={field.name}>{field.label}{field.required ? "（必填）" : ""}<input
        type={field.type} autoComplete={field.autoComplete} required={field.required} maxLength={field.max} value={s.input[field.name]} disabled={s.pending}
        onChange={e => c.edit(field.name, e.currentTarget.value)} /></label>)}
      <label className={styles.field}>留言（可选）<textarea rows={4} maxLength={2000} value={s.input.message} disabled={s.pending} onChange={e => c.edit("message", e.currentTarget.value)} /></label>
      <label><input type="checkbox" required checked={s.input.consent} disabled={s.pending} onChange={e => c.edit("consent", e.currentTarget.checked)} />
        我同意提交上述信息，并由活动所属企业就本次活动联系我。</label>
      <div className={styles.actions}><button type="submit" className={styles.primary} disabled={s.pending || !s.input.consent || s.rateLimited}>{s.pending ? "正在提交…" : "提交联系信息"}</button></div>
      {s.rateLimited && <p role="status">提交已暂停，请稍后重新打开活动再试。</p>}
    </form>}
  </section>;
}
function PublicLeadSession(props: PublicLeadFormProps) {
  const [controller] = useState(() => createPublicLeadController(props));
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  useEffect(() => { controller.start(); return () => controller.dispose(); }, [controller]);
  return <PublicLeadFormView state={state} controller={controller} />;
}
export function PublicLeadForm(props: PublicLeadFormProps) { return <PublicLeadSession key={props.slug} {...props} />; }
