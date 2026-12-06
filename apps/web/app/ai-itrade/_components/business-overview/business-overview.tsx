"use client";
import { useBusinessText } from "../business-locale/context";
import { messages } from "./messages";

import { useEffect, useState, useSyncExternalStore } from "react";
import { OverviewPresentation } from "./presentation";
import { createBusinessOverviewController, type BusinessOverviewController, type BusinessOverviewState } from "./state";
import { metricLabels, type BusinessOverviewProps } from "./types";
import styles from "./business-overview.module.css";

export function BusinessOverviewView({ props, state, controller }: {
  props: BusinessOverviewProps; state: BusinessOverviewState; controller: BusinessOverviewController;
}) {
  return OverviewPresentation({ props, state, controller, labels: metricLabels });
}

function BusinessOverviewSession(props: BusinessOverviewProps & { enterprise: NonNullable<BusinessOverviewProps["enterprise"]> }) {
  const [controller] = useState(() => createBusinessOverviewController({ api: props.api, enterpriseId: props.enterprise.id,
    synthetic: props.enterprise.synthetic, onOpenRecord: props.onOpenRecord }));
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  useEffect(() => { void controller.start(); return () => controller.dispose(); }, [controller]);
  useEffect(() => { controller.setApi(props.api); }, [controller, props.api]);
  useEffect(() => { controller.setOnOpenRecord(props.onOpenRecord); }, [controller, props.onOpenRecord]);
  return <BusinessOverviewView props={props} state={state} controller={controller} />;
}

/** Re-login, enterprise and data-mode changes immediately remount an empty private view. */
export function BusinessOverview(props: BusinessOverviewProps) {
  const t = useBusinessText(messages);
  if (!props.enterprise || !props.sessionKey) return <section className={styles.workbench}><h1>{t("当前企业业务处理工作台")}</h1><p role="status">{t("请选择已授权企业并核验登录状态。")}</p></section>;
  return <BusinessOverviewSession key={JSON.stringify([props.sessionKey, props.enterprise.id, props.enterprise.synthetic])} {...props} enterprise={props.enterprise} />;
}
