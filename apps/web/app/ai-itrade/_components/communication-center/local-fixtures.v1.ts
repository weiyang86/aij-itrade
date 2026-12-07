import type { ChannelId } from "./contract";

/** Authored synthetic history, version 1. No customer, provider or model output. */
export type LocalMessage = Readonly<{ direction: "inbound" | "outbound"; at: string; text: string }>;
export type LocalConversation = Readonly<{
  id: string; channel: ChannelId; synthetic: true; contact: string; company: string; role: string;
  market: string; email: string; product: string; subject: string; unreviewed: boolean; messages: readonly LocalMessage[];
}>;
export const LOCAL_CHANNEL_FIXTURE = {
  version: "b47-communication-v1",
  source: "Authored synthetic business conversations for local software testing",
  transport: "in-memory-readonly",
  snapshotAt: "2026-12-04T10:00:00Z",
  timeZone: "UTC",
  conversations: [
    {
      id: "synthetic-tg-p500", channel: "telegram", synthetic: true, contact: "Maya Pratama", company: "Nusa Outdoor Test Trading",
      role: "采购经理", market: "Indonesia · Jakarta", email: "maya@nusa-outdoor.example.invalid", product: "P500 · 512Wh", subject: "露营零售首批采购", unreviewed: true,
      messages: [
        { direction: "inbound", at: "2026-12-03T07:10:00Z", text: "Hello, we are planning a camping retail launch in Jakarta. Can you quote 120 P500 512Wh units with Type G adapters?" },
        { direction: "outbound", at: "2026-12-03T07:24:00Z", text: "We have recorded 120 units and Type G adapters in the inquiry. Please confirm the retail packaging language and whether you need a separate solar-panel quotation." },
        { direction: "inbound", at: "2026-12-03T08:05:00Z", text: "English packaging, please. Quote the panels separately. We also need the battery transport documentation before selecting a forwarder." },
        { direction: "outbound", at: "2026-12-03T08:18:00Z", text: "Understood. The quotation checklist now covers the P500, optional panels, packaging and battery transport documents. Freight and lead time still need confirmation." },
        { direction: "inbound", at: "2026-12-04T08:35:00Z", text: "Please include carton dimensions and gross weight so our forwarder can estimate the Jakarta shipment." },
      ],
    },
    {
      id: "synthetic-tg-h30", channel: "telegram", synthetic: true, contact: "Arun Sethi", company: "Siam Mobile Test Supply",
      role: "产品负责人", market: "Thailand · Bangkok", email: "arun@siam-mobile.example.invalid", product: "H30 · 30W", subject: "USB-C 充电器包装确认", unreviewed: false,
      messages: [
        { direction: "inbound", at: "2026-12-02T06:20:00Z", text: "We are reviewing the H30 30W USB-C charger for our Bangkok stores. Can the retail box carry Thai and English instructions?" },
        { direction: "outbound", at: "2026-12-02T06:40:00Z", text: "We can review bilingual artwork. Please share the required plug format, label text and target quantity before we confirm the packaging plan." },
        { direction: "inbound", at: "2026-12-03T06:15:00Z", text: "The first order is 2,000 units. Please keep the H30 model code visible and send a packaging proof for our approval." },
        { direction: "outbound", at: "2026-12-03T06:32:00Z", text: "The proof checklist includes the model code, 30W rating, Thai/English instructions and barcode position. Production approval remains subject to your artwork sign-off." },
      ],
    },
    {
      id: "synthetic-tg-f12", channel: "telegram", synthetic: true, contact: "Linh Nguyen", company: "Mekong Auto Test Parts",
      role: "渠道采购", market: "Vietnam · Ho Chi Minh City", email: "linh@mekong-auto.example.invalid", product: "F12 · Cabin filter", subject: "车型适配与样品计划", unreviewed: false,
      messages: [
        { direction: "inbound", at: "2026-12-02T08:10:00Z", text: "We need F12 cabin filters for a service-chain trial. Could you check compatibility against our vehicle list before pricing 600 pieces?" },
        { direction: "outbound", at: "2026-12-02T08:28:00Z", text: "Please provide model years and original part numbers. We will compare dimensions and fitment before confirming any compatible vehicle models." },
        { direction: "inbound", at: "2026-12-03T09:00:00Z", text: "We will supply the part-number list first. Please plan 12 trial samples and keep the 600-piece order conditional on the workshop fit test." },
        { direction: "outbound", at: "2026-12-03T09:12:00Z", text: "Recorded: 12 trial samples, fitment review first, and a conditional 600-piece order. No vehicle compatibility has been confirmed yet." },
      ],
    },
    {
      id: "synthetic-wa-p500", channel: "whatsapp", synthetic: true, contact: "Daniel Lim", company: "Harbour Energy Test Retail",
      role: "采购经理", market: "Singapore", email: "daniel@harbour-energy.example.invalid", product: "P500 · 512Wh", subject: "储能备货与运输文件", unreviewed: true,
      messages: [
        { direction: "inbound", at: "2026-12-03T03:05:00Z", text: "We are comparing portable power stations for a weekend retail campaign. Please prepare a quotation for 80 P500 512Wh units." },
        { direction: "outbound", at: "2026-12-03T03:22:00Z", text: "To prepare the quote, please confirm the destination warehouse, required plug and whether the campaign needs a display sample." },
        { direction: "inbound", at: "2026-12-03T04:10:00Z", text: "Singapore warehouse, Type G plug and two display samples. We need the battery transport file list for our logistics team." },
        { direction: "outbound", at: "2026-12-03T04:28:00Z", text: "The quotation scope is 80 retail units plus two display samples. We will verify the transport file list and warehouse delivery terms before confirming shipment." },
        { direction: "inbound", at: "2026-12-04T07:50:00Z", text: "Can you separate the sample cost from the bulk order and state the quotation validity period?" },
      ],
    },
    {
      id: "synthetic-wa-h30", channel: "whatsapp", synthetic: true, contact: "Sari Putri", company: "Orbit Digital Test Distribution",
      role: "渠道采购", market: "Indonesia · Surabaya", email: "sari@orbit-digital.example.invalid", product: "H30 · 30W", subject: "首批订单与标签审核", unreviewed: false,
      messages: [
        { direction: "inbound", at: "2026-12-02T04:40:00Z", text: "For the H30 30W charger, our initial plan is 1,500 units. Please split the quote into product, local-language packaging and freight." },
        { direction: "outbound", at: "2026-12-02T05:03:00Z", text: "We will separate those items. Please confirm the destination and send your Indonesian label requirements for review." },
        { direction: "inbound", at: "2026-12-03T05:40:00Z", text: "Delivery to Surabaya. Keep the label proof separate from the commercial quotation so our compliance team can review it." },
        { direction: "outbound", at: "2026-12-03T05:55:00Z", text: "Noted. The commercial quote and label proof will be separate review items. Final packaging and dispatch depend on approval of the label requirements." },
      ],
    },
    {
      id: "synthetic-wa-f12", channel: "whatsapp", synthetic: true, contact: "Minh Tran", company: "Delta Workshop Test Network",
      role: "售后负责人", market: "Vietnam · Hanoi", email: "minh@delta-workshop.example.invalid", product: "F12 · Cabin filter", subject: "维修门店试装反馈", unreviewed: false,
      messages: [
        { direction: "inbound", at: "2026-12-02T09:30:00Z", text: "Our workshop trial of the F12 cabin filter needs an installation checklist and a way to record fitment feedback." },
        { direction: "outbound", at: "2026-12-02T09:48:00Z", text: "Please record the vehicle model, model year, original part number and filter dimensions. Keep each sample result separate before approving replenishment." },
        { direction: "inbound", at: "2026-12-03T07:30:00Z", text: "We will test at three workshops. Please leave the replenishment quantity open until all three fitment sheets have been reviewed." },
        { direction: "outbound", at: "2026-12-03T07:42:00Z", text: "Agreed. The next review is the three fitment sheets; no replenishment order or compatibility claim is confirmed in this conversation." },
      ],
    },
    {
      id: "synthetic-wc-p500", channel: "wecom", synthetic: true, contact: "陈雨", company: "远航户外测试贸易",
      role: "外贸跟单", market: "China · Shenzhen", email: "chenyu@outdoor-trade.example.invalid", product: "P500 · 512Wh", subject: "出货资料清单核对", unreviewed: false,
      messages: [
        { direction: "inbound", at: "2026-12-02T02:10:00Z", text: "P500 512Wh 的印尼客户正在核对首批备货，请先整理产品参数、包装尺寸和电池运输资料清单。" },
        { direction: "outbound", at: "2026-12-02T02:26:00Z", text: "已记录资料范围。运输方式和目的仓还需客户确认，清单中会把产品规格与承运要求分开。" },
        { direction: "inbound", at: "2026-12-03T02:50:00Z", text: "请把太阳能板作为独立选配列出，样品和大货分别核价，暂时不要给出最终出货日期。" },
        { direction: "outbound", at: "2026-12-03T03:06:00Z", text: "核对项已拆分为 P500 主机、太阳能板、样品与大货。最终报价、资料适用性和交期均保留为待确认项。" },
      ],
    },
    {
      id: "synthetic-wc-h30", channel: "wecom", synthetic: true, contact: "周宁", company: "汇联数码测试供应链",
      role: "产品负责人", market: "China · Dongguan", email: "zhouning@digital-supply.example.invalid", product: "H30 · 30W", subject: "泰英双语包装校样", unreviewed: false,
      messages: [
        { direction: "inbound", at: "2026-12-02T03:15:00Z", text: "H30 30W 充电器的泰国订单需要双语包装校样，条码位置和型号标识请单独标注。" },
        { direction: "outbound", at: "2026-12-02T03:32:00Z", text: "请先确认插脚规格、标签要求及条码文件。校样仅供审核，客户确认后再进入生产排期。" },
        { direction: "inbound", at: "2026-12-03T04:20:00Z", text: "数量按 2,000 台评估。请把彩盒、说明书与外箱标签分别列入审核表，不合并成一个确认项。" },
        { direction: "outbound", at: "2026-12-03T04:38:00Z", text: "审核表将分为彩盒、说明书、外箱标签三项；型号 H30 与 30W 参数保持一致，未获确认前不排产。" },
      ],
    },
    {
      id: "synthetic-wc-f12", channel: "wecom", synthetic: true, contact: "林悦", company: "新途汽配测试出口",
      role: "售后负责人", market: "China · Ningbo", email: "linyue@auto-export.example.invalid", product: "F12 · Cabin filter", subject: "滤清器试装与补货评估", unreviewed: true,
      messages: [
        { direction: "inbound", at: "2026-12-03T01:35:00Z", text: "越南维修门店希望先试装 F12 空调滤清器，首批 12 件样品，后续按 600 件做采购评估。" },
        { direction: "outbound", at: "2026-12-03T01:52:00Z", text: "请补充车型年份、原厂件号和尺寸表。先确认样品适配，再核对 600 件采购方案。" },
        { direction: "inbound", at: "2026-12-03T02:16:00Z", text: "适配表会按门店整理。客户还需要安装注意事项以及外箱每箱数量，报价中请分开样品与大货。" },
        { direction: "outbound", at: "2026-12-03T02:30:00Z", text: "已整理为适配资料、安装说明、装箱数量、样品与大货五项核对清单；适配结论等待试装结果。" },
        { direction: "inbound", at: "2026-12-04T09:10:00Z", text: "请在下一轮核对时保留三家门店各自的试装记录，不要把一家的结果直接用于其他车型。" },
      ],
    },
  ],
} as const satisfies { version: string; source: string; transport: string; snapshotAt: string; timeZone: string; conversations: readonly LocalConversation[] };
