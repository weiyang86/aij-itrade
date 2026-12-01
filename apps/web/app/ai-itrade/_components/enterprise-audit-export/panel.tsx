"use client";

import { Alert, Button, Space } from "antd";
import { exportDisabledReason } from "./model";
import type { EnterpriseAuditExportToolbarProps } from "./types";

/** Small controlled addition to the original Admin audit toolbar; its filters remain authoritative. */
export function EnterpriseAuditExportToolbar(props: EnterpriseAuditExportToolbarProps) {
  const reason = exportDisabledReason(props);
  return <Space orientation="vertical" size="small" aria-label="企业业务审计导出">
    <Space wrap>
      <Button disabled={!!reason} loading={props.pending} onClick={() => { if (!exportDisabledReason(props)) props.onExport?.(); }}>导出脱敏 CSV</Button>
      <span className="admin-help">按当前已应用筛选导出，单次最多 500 条；超出范围请缩短时间或增加精确筛选。</span>
    </Space>
    {reason && <span className="admin-help" role="status">{reason}</span>}
    {props.error && <Alert type="error" showIcon role="alert" title={props.error} />}
    {props.notice && <span role="status">{props.notice}</span>}
  </Space>;
}
