"use client";

import { Alert, Button, Card, Input, Popconfirm, Space, Tag } from "antd";
import { useEffect, useRef, useState } from "react";
import { billingOffers, type BillingAdminRequest } from "../../../../../ai-itrade/_components/member-billing/contract";
import type { AdminSettingsRequest } from "./types";

const path = "/admin/plugins/ai-itrade/member-billing/requests";
const labels = { plus: "Plus 订阅", pro: "Pro 订阅", website: "AI 建站", knowledge: "企业知识问答", reports: "经营分析报告",
  "points-100": "充值 100 积分", "points-300": "充值 300 积分", "points-1000": "充值 1000 积分" } as const;
const amount = new Intl.NumberFormat("zh-CN", { style: "currency", currency: "CNY" });

export function MemberBillingManagement({ request }: { request: AdminSettingsRequest }) {
  const active = useRef(true);
  const sequence = useRef(0);
  const [id, setId] = useState("");
  const [rows, setRows] = useState<BillingAdminRequest[]>();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string }>();
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);

  async function load(reference = id.trim()) {
    const revision = ++sequence.current;
    setMessage(undefined); setPending(true);
    try {
      const result = await request<BillingAdminRequest[]>(reference ? path + "?" + new URLSearchParams({ id: reference }) : path);
      if (active.current && sequence.current === revision) setRows(result);
    } catch {
      if (active.current && sequence.current === revision) {
        setRows(undefined); setMessage({ type: "error", text: "暂时无法读取申请。请核对编号或权限后重试。" });
      }
    } finally { if (active.current && sequence.current === revision) setPending(false); }
  }

  async function complete(row: BillingAdminRequest, settlement: "offline" | "points") {
    const revision = ++sequence.current;
    setPending(true); setMessage(undefined);
    try {
      const result = await request<BillingAdminRequest>(path + "/" + encodeURIComponent(row.id) + "/complete", "POST", { settlement });
      if (active.current && sequence.current === revision) {
        setRows(current => current?.map(item => item.id === row.id ? { ...item, ...result } : item));
        setMessage({ type: "success", text: "申请已处理。账户积分或服务状态已更新。" });
      }
    } catch {
      if (active.current && sequence.current === revision) {
        setMessage({ type: "error", text: "处理未完成。请核对收款、积分余额或申请是否由其他同事处理，再按编号查询。" });
      }
    } finally { if (active.current && sequence.current === revision) setPending(false); }
  }

  return <Card title="积分与应用申请" style={{ marginTop: 16 }}>
    <Space direction="vertical" size="middle" style={{ display: "flex" }}>
      <Space.Compact style={{ maxWidth: 440, width: "100%" }}>
        <Input aria-label="申请编号" placeholder="粘贴客户的申请编号" maxLength={36} value={id} onChange={event => setId(event.target.value)}
          onPressEnter={() => void load()} disabled={pending} />
        <Button onClick={() => void load()} loading={pending} disabled={!id.trim()}>查询</Button>
      </Space.Compact>
      <Button onClick={() => { setId(""); void load(""); }} loading={pending}>查看待处理申请</Button>
      {message && <Alert showIcon type={message.type} title={message.text} />}
      {rows?.length === 0 && <p>没有符合条件的申请。</p>}
      {rows?.map(row => (
        <Card size="small" key={row.id} title={labels[row.offer] ?? row.offer} extra={<Tag color={row.status === "completed" ? "green" : "gold"}>{row.status === "completed" ? "已完成" : "待确认"}</Tag>}>
          <Space direction="vertical">
            <span>{row.memberName} · {amount.format(row.priceMinor / 100)}{row.creditPoints > 0 ? ` · +${row.creditPoints} 积分` : ` · ${row.durationDays} 天`}</span>
            <code>{row.id}</code>
            {row.status === "pending" && <Space wrap>
              <Popconfirm title="确认线下收款已经核实？" onConfirm={() => complete(row, "offline")} okText="确认处理" cancelText="取消">
                <Button type="primary" disabled={pending}>确认收款并处理</Button>
              </Popconfirm>
              {billingOffers[row.offer]?.kind === "application" && <Popconfirm title={`确认扣除 ${row.priceMinor / 100} 积分并开通？`}
                onConfirm={() => complete(row, "points")} okText="确认处理" cancelText="取消">
                <Button disabled={pending}>使用积分结算</Button>
              </Popconfirm>}
            </Space>}
          </Space>
        </Card>
      ))}
    </Space>
  </Card>;
}
