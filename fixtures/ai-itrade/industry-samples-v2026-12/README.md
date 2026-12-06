# 三行业合成样例 v2026.12

`samples.json` 是新版正文的单一真值，UTF-8、无凭据、无真实企业/客户。固定行业 ID 与主题保持原合同，九篇使用独立稳定 `b45-v2026-12-*` documentCode；每篇均含 datasetVersion，正文标注合成演练及人工核对。此包不是法规、认证、市场调查或真实交易依据，不能用于自动合规判定。

Web `industry-catalog/samples.ts` 直接静态导入此 JSON，仅从当前行业与主题选择一篇；`loadSample()` 填原 text/CSV 草稿，不请求 API、不提交，不允许覆盖已绑定的请求。自由 text/CSV 编辑与原明确导入入口保持可用。CSV 下载由同一正文安全引用每个单元格，三列保持 `documentCode,title,content`，每篇符合原 2,000 字符/单元格、50KiB、10 行上限。切换界面语言只翻译 UI，样例及用户输入的原文语言保持不变。

## 根集成消费方式

根 M 在已核验的本机合成企业，用原 HTTP/CSRF/会话工具逐篇调用既有 `POST /client/plugins/ai-itrade/industry-catalog/batches`，不新增导入 owner。读取根相对路径 `fixtures/ai-itrade/industry-samples-v2026-12/samples.json`，对 `documents` 显式映射原 DTO 字段：

```js
const body = {
  enterpriseId: verifiedSyntheticEnterpriseId,
  industry: sample.industry,
  theme: sample.theme,
  format: "text",
  documentCode: sample.documentCode,
  title: sample.title,
  content: sample.content,
  idempotencyKey: sample.documentCode,
};
```

不要把 `datasetVersion`、`synthetic` 或整份 JSON 当作请求字段（原 DTO 拒绝额外字段）；datasetVersion 已包含于正文。每篇属于不同的行业/主题组合，需九个明确导入请求，不把九篇混成同一组合。稳定请求键供同输入重试；新请求键的相同正文仍由原 owner checksum 去重。正文不可就地变更，下一版使用新版本目录与编号。根验收必须保留原资料与旧批次，回读准确来源版本/标题/正文/校验和并验证查询及拒绝路径，不能把本卡内存测试当作实际入库证据。

## 演练口径核对

| 产品 / 目标渠道 | 数量 × 单价 / 货款 USD | 30% / 70% USD | 包装 / 总毛重 / 体积 | 直接成本 / 贡献 USD |
| --- | --- | --- | --- | --- |
| P500 512Wh/500W 储能 / 德国户外分销 | 200 × 180 / 36,000 | 10,800 / 25,200 | 50 箱×4台 / 1,440kg / 6m³ | 29,000 / 7,000（约19.44%） |
| H30 30W 单口充电器 / 荷兰配件分销 | 1,000 × 5 / 5,000 | 1,500 / 3,500 | 10 箱×100件 / 100kg / 0.4m³ | 3,500 / 1,500（30%） |
| F12 座舱滤芯 / 越南配件维修渠道 | 600 × 4 / 2,400 | 720 / 1,680 | 20 箱×30套 / 180kg / 0.9m³ | 1,680 / 720（30%） |

均为拟 FCA 指定交货点（地址、术语版本待双方书面确认），不含主运、保险及进口税费，贡献未扣期间费用，非净利润。备货日数分别为 30/20/25 个自然日，起点均为预付款到账及规格/图样确认；不代表承诺的到货时间。无伪造法规编号、税率、证书、客户或账户。
