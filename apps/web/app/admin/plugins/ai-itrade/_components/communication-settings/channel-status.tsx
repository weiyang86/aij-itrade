"use client";
import { useEffect, useState } from "react";
import { Alert, Empty, Spin, Table, Tag } from "antd";
import {
  CONNECTION_STATUS_LABELS, parseAdminChannelConnectionsSnapshot,
  type AdminChannelConnectionsSnapshot, type ConnectionStatus,
} from "../../../../../ai-itrade/_components/channel-connections/contract";

export function EnterpriseChannelStatusPanel(props: {
  load: () => Promise<AdminChannelConnectionsSnapshot>;
  sessionKey: string;
}) {
  const [snapshot, setSnapshot] = useState<AdminChannelConnectionsSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    let alive = true;
    setLoading(true); setError("");
    void props.load().then(value => {
      if (!alive) return;
      setSnapshot(parseAdminChannelConnectionsSnapshot(value));
    }).catch(() => {
      if (!alive) return;
      setError("企业渠道对接状态未能读取。");
      setSnapshot(null);
    }).finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [props.load, props.sessionKey]);

  const color = (status: ConnectionStatus) => status === "connected" ? "success" : status === "saved" ? "processing" : "default";

  return <section className="admin-table-panel" aria-label="各企业渠道对接状态">
    <h2>各企业渠道对接状态</h2>
    <Alert type="info" showIcon title="客户端为企业填写入口" description="以下只展示是否已配置与状态。密钥不回显；已保存未验证不等于已连接，后台也不会假装完成平台联调。" style={{ marginBottom: 12 }} />
    {error && <Alert type="error" showIcon title={error} style={{ marginBottom: 12 }} />}
    {loading && <Spin size="small" />}
    {!loading && snapshot && !snapshot.enterprises.length && <Empty description="当前项目尚无企业" />}
    {!loading && snapshot && !!snapshot.enterprises.length && <Table
      rowKey="enterpriseId"
      pagination={false}
      size="small"
      dataSource={snapshot.enterprises}
      columns={[
        { title: "企业", dataIndex: "name", render: (name: string, row) => <span>{name}{row.synthetic ? " · 合成" : ""} <small style={{ color: "#8a9bb0" }}>{row.code}</small></span> },
        ...(["telegram", "whatsapp", "wecom"] as const).map(id => ({
          title: id === "wecom" ? "企业微信" : id === "whatsapp" ? "WhatsApp" : "Telegram",
          key: id,
          render: (_: unknown, row: AdminChannelConnectionsSnapshot["enterprises"][number]) => {
            const channel = row.channels.find(item => item.id === id)!;
            return <Tag color={color(channel.status)}>{CONNECTION_STATUS_LABELS[channel.status]}</Tag>;
          },
        })),
      ]}
    />}
  </section>;
}
