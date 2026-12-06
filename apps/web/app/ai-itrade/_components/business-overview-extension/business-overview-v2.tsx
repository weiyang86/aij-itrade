"use client";
import { useBusinessText } from "../business-locale/context";
import { messages } from "./messages";

import { useEffect, useState, useSyncExternalStore } from "react";
import { OverviewPresentation } from "../business-overview/presentation";
import styles from "../business-overview/business-overview.module.css";
import { createBusinessOverviewControllerV2, type BusinessOverviewControllerV2 } from "./state";
import { metricLabelsV2, type BusinessOverviewPropsV2 } from "./types";

export function BusinessOverviewViewV2({ props, state, controller }: {
  props: BusinessOverviewPropsV2; state: ReturnType<BusinessOverviewControllerV2["getSnapshot"]>; controller: BusinessOverviewControllerV2;
}) {
  const t = useBusinessText(messages);
  return OverviewPresentation({ props, state, controller, labels: metricLabelsV2,
    note: t("发布记录包含已撤回记录，不代表当前有效链接；线索记录包含全部跟进状态，不代表唯一客户数或成交数。") });
}
function BusinessOverviewSessionV2(props: BusinessOverviewPropsV2 & { enterprise: NonNullable<BusinessOverviewPropsV2["enterprise"]> }) {
  const [controller] = useState(() => createBusinessOverviewControllerV2({ api: props.api, enterpriseId: props.enterprise.id,
    synthetic: props.enterprise.synthetic, onOpenRecord: props.onOpenRecord }));
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  useEffect(() => { void controller.start(); return () => controller.dispose(); }, [controller]);
  useEffect(() => { controller.setApi(props.api); }, [controller, props.api]);
  useEffect(() => { controller.setOnOpenRecord(props.onOpenRecord); }, [controller, props.onOpenRecord]);
  return <BusinessOverviewViewV2 props={props} state={state} controller={controller} />;
}
export function BusinessOverviewV2(props: BusinessOverviewPropsV2) {
  const t = useBusinessText(messages);
  if (!props.enterprise || !props.sessionKey) return <section className={styles.workbench}><h1>{t("当前企业业务处理工作台")}</h1><p role="status">{t("请选择已授权企业并核验登录状态。")}</p></section>;
  return <BusinessOverviewSessionV2 key={JSON.stringify([props.sessionKey, props.enterprise.id, props.enterprise.synthetic])} {...props} enterprise={props.enterprise} />;
}
