"use client";

import { useEffect, useId, useState, useSyncExternalStore } from "react";
import { portalText, preferenceLanguageOptions } from "./dictionary";
import { createPersonalPreferencesController, type PersonalPreferencesController } from "./state";
import { preferenceIdentityKey, type PersonalPreferences, type PersonalPreferencesApi, type PreferenceDraft,
  type PreferenceIdentity, type PreferenceLanguage, type PreferencesState } from "./types";
import styles from "./styles.module.css";

export type PersonalPreferencesPanelProps = Readonly<{
  api: PersonalPreferencesApi; identity: PreferenceIdentity | null; locale: PreferenceLanguage;
  writable?: boolean; onApplied?: (value: PersonalPreferences) => void;
}>;
/** Mount inside the original client host. Identity includes an opaque lifecycle key, never credentials. */
export function PersonalPreferencesPanel(props: PersonalPreferencesPanelProps) {
  if (!props.identity) return <section className={styles.panel} lang={props.locale}><h1>{portalText(props.locale, "preferences.title")}</h1>
    <p role="status">{portalText(props.locale, "preferences.signIn")}</p></section>;
  return <BoundPreferences key={JSON.stringify([preferenceIdentityKey(props.identity), props.writable !== false])} {...props} identity={props.identity} />;
}
function BoundPreferences(props: PersonalPreferencesPanelProps & { identity: PreferenceIdentity }) {
  const [controller] = useState(() => createPersonalPreferencesController(props));
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  useEffect(() => { void controller.start(); return () => controller.dispose(); }, [controller]);
  return <PersonalPreferencesForm locale={props.locale} state={state} writable={props.writable}
    onChange={controller.change} onSave={() => void controller.save()} onRetry={() => void controller.start()}
    onReadLatest={() => void controller.readLatest()} onUseLatest={controller.useLatest} onKeepDraft={controller.keepDraftOnLatest} />;
}

export type PersonalPreferencesFormProps = Readonly<{
  locale: PreferenceLanguage; state: PreferencesState; writable?: boolean;
  onChange: (patch: Partial<PreferenceDraft>) => void; onSave: () => void; onRetry: () => void;
  onReadLatest: () => void; onUseLatest: () => void; onKeepDraft: () => void;
}>;
/** Fully controlled form, also exported for host-specific composition. Native selects keep keyboard behavior. */
export function PersonalPreferencesForm(props: PersonalPreferencesFormProps) {
  const { state, locale } = props, id = useId();
  const t = (key: Parameters<typeof portalText>[1]) => portalText(locale, key);
  const busy = state.phase === "loading" || state.phase === "saving";
  const disabled = busy || props.writable === false || !state.data || !state.draft || state.phase === "denied";
  const status = state.phase === "loading" ? t("preferences.loading") : state.phase === "saving" ? t("preferences.saving")
    : state.phase === "saved" ? t("preferences.saved") : state.phase === "conflict" ? t(state.latest ? "preferences.latestReady" : "preferences.conflict") : null;
  const error = state.error === "denied" ? t("preferences.denied") : state.error === "invalid" ? t("preferences.invalid")
    : state.error === "unavailable" ? t(state.draft ? "preferences.saveFailed" : "preferences.failed") : null;
  return <section className={styles.panel} lang={locale} aria-busy={busy} aria-labelledby={`${id}-title`}>
    <header><h1 id={`${id}-title`}>{t("preferences.title")}</h1><p>{t("preferences.description")}</p></header>
    <p className={styles.scope}>{t("preferences.scope")}</p>
    <div className={styles.feedback} role="status" aria-live="polite">{status}</div>
    {error && <p className={styles.error} role="alert">{error}</p>}
    {props.writable === false && <p role="note">{t("preferences.readOnly")}</p>}
    {state.data && <p className={styles.metadata}>{t(state.data.source === "personal" ? "preferences.personal" : "preferences.projectDefault")}
      <span>{t("preferences.revision")} {state.data.revision}</span>
      {state.data.updatedAt && <span>{t("preferences.updatedAt")} <time dateTime={state.data.updatedAt}>{state.data.updatedAt}</time></span>}</p>}
    <form onSubmit={event => { event.preventDefault(); if (!disabled && state.phase !== "conflict") props.onSave(); }}>
      <fieldset disabled={disabled} className={styles.fields}>
        <div className={styles.field}><label htmlFor={`${id}-ui`}>{t("preferences.uiLocale")}</label>
          <select id={`${id}-ui`} value={state.draft?.uiLocale ?? ""} onChange={event => props.onChange({ uiLocale: event.target.value as PreferenceLanguage })}>
            {!state.draft && <option value="">—</option>}{preferenceLanguageOptions.map(option => <option key={option.value} value={option.value} lang={option.value}>{option.label}</option>)}
          </select></div>
        <div className={styles.field}><label htmlFor={`${id}-business`}>{t("preferences.businessLanguage")}</label>
          <select id={`${id}-business`} aria-describedby={`${id}-hint`} value={state.draft?.defaultBusinessLanguage ?? ""}
            onChange={event => props.onChange({ defaultBusinessLanguage: event.target.value as PreferenceLanguage })}>
            {!state.draft && <option value="">—</option>}{preferenceLanguageOptions.map(option => <option key={option.value} value={option.value} lang={option.value}>{option.label}</option>)}
          </select><p id={`${id}-hint`} className={styles.hint}>{t("preferences.businessHint")}</p></div>
      </fieldset>
      <div className={styles.actions}>
        <button className={styles.primary} type="submit" disabled={disabled || state.phase === "conflict"}>{t(state.phase === "saving" ? "preferences.saving" : "preferences.save")}</button>
        {state.phase === "error" && !state.draft && <button type="button" onClick={props.onRetry}>{t("preferences.retry")}</button>}
        {state.phase === "conflict" && <button type="button" onClick={props.onReadLatest}>{t("preferences.readLatest")}</button>}
        {state.phase === "conflict" && state.latest && <><button type="button" onClick={props.onUseLatest}>{t("preferences.useLatest")}</button>
          <button type="button" disabled={props.writable === false} onClick={props.onKeepDraft}>{t("preferences.keepDraft")}</button></>}
      </div>
    </form>
  </section>;
}
export type { PersonalPreferencesController };
