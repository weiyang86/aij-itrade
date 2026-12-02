# IT-B23-A 经营工作台与AI分析决策门户

状态：CANDIDATE_READY，OWNER_CHECK_PENDING，Writer STOP。没有候选提交；不可标记 CODE_VERIFIED。

- 工作区：`/Users/lei/orca/workspaces/aij-itrade/ITRADE-B23-A`，分支 `weiyang86/ITRADE-B23-A`。
- Task `task_4fdeaec69dd5`，Dispatch `ctx_1a54ebe59843`，起始与当前 HEAD `844e37664f6b07e97098935a62abb9c4f9120227`。
- 只新增本目录和相邻 `analysis-decision/`；共享 host、路由、导航、registry、依赖、环境和数据库均未写入。未 push、部署或调用模型。

实际差异与复用

- `OperatingWorkspace` / `OperatingWorkspaceView`：经营工作台、问候、企业与合成范围标识、授权快捷入口、八项 V2 处理指标、7/30/90 天、服务端范围与统计口径、规则指引、不可用风险汇总、原明细与分页。
- `state.ts` 仅包装原 `business-overview-extension/state.ts` 的控制器，增加经过校验的错误 CID。原控制器继续独占统计、分页、取消、迟到响应、响应校验与安全记录打开逻辑；没有新 transport、API envelope 或业务 DTO。
- `model.ts` 只匹配宿主实际授权导航项；三类入口采用 `marketing`、`trade` 和 `analysis` / `analysis-decision` / 原 `business-questions` / 原 `business-overview` 的授权项，href 原样交还宿主。没有自行登记权限或链接。
- 最近记录按需选择营销、贸易、报告、线索分类；初始只读取一次 overview，不自动扫四类列表。选中任一分类或指标才读单页 details，沿用原 `asOf` 和固定 `pageSize=20`。点击切窗、刷新、换身份时沿用原取消和清空逻辑；没有增加请求池。
- 列表总数来自 `details.total`，不会用当前页行数替代；记录 opener 原样保留 publication/lead 的 campaignId、publicationId。原 V2 校验拒绝其他企业、范围、可见性及不安全 href。
- 规则指引只解释本次返回的真实计数；0 和 unavailable 分开。未推算待办、风险、收入、ROI 或成交额。风险汇总明确未接入。
- `AnalysisDecisionWorkspace`：原型蓝色 hero 和两个固定页签；只接受原组件 ReactNode。首次访问才挂载问数，访问后用 hidden 保留，不重复实现问数或模型执行。未使用 URL 选择器、浏览器持久化、自动提交或自动 Run 同步。
- CSS 沿用原 shell 的 `--shell-unit`、蓝色与边框色；四列指标在窄屏变两列、操作区在小屏纵排。没有新 shell 或外部字体。

生产者核对

- 原来源：`business-overview/{types,controller,model}.ts`、`business-overview-extension/{types,state,model}.ts`、原宿主 overview / questions 接线，以及 baseline `dashboardView` L4209 / `analysisView` L7364。
- `producer-sample.json` 仅供测试，摘自总控 `/tmp/B23-producer-samples.json` 的真实服务端序列化 overview/details；没有复制 context 或任何认证信息。来源 SHA 为本卡基线，生成于 `2026-12-02T02:57:11.289Z`。
- 真实样本的 overview 含八项指标，原校验接受。该 details 样本为 `pageSize=2`，原前端控制器合同是 20；测试明确验证其被拒绝，不改样本或把它冒充请求 20 的成功响应。总控真实 HTTP 验收应另取同 asOf、pageSize=20 的响应。
- 产品入口从不导入测试样本或 test-fixtures；实际数据只能由传入的原 `BusinessOverviewApiV2` 提供。

导出与宿主示例

```tsx
import { OperatingWorkspace } from "../_components/operating-workspace";
import { AnalysisDecisionWorkspace } from "../_components/analysis-decision";
import { BusinessOverviewV2 } from "../_components/business-overview-extension";
import { BusinessQuestionsPanel } from "../_components/business-questions";
import type { BusinessOverviewPropsV2 } from "../_components/business-overview-extension";
import type { BusinessQuestionsProps } from "../_components/business-questions/types";

// overviewProps: BusinessOverviewPropsV2 = 原 overviewApi、enterprise、sessionKey、onOpenRecord。
// questionProps: BusinessQuestionsProps = 原 questionsApi、权限和原导出回调，V1 合同保持原样。
<OperatingWorkspace {...overviewProps}
  displayName={displayName}
  navigationItems={authorizedNavigationItems}
  onNavigate={href => router.push(href)} />

<AnalysisDecisionWorkspace
  key={JSON.stringify([overviewProps.sessionKey, overviewProps.enterprise?.id, overviewProps.enterprise?.synthetic])}
  overview={<BusinessOverviewV2 {...overviewProps} />}
  questions={<BusinessQuestionsPanel {...questionProps} />} />
```

`OperatingWorkspaceProps` 直接继承 `BusinessOverviewPropsV2`，额外字段为冻结的 displayName、navigationItems、onNavigate。原 API 的返回类型仍是 `BusinessOverviewSnapshotV2` / `OverviewDetailsV2`；没有 `{ data: ... }` 等新增 envelope。原宿主负责添加 enterpriseId/campaignId 到记录导航、当前授权目录、刷新授权与共享 shell。请只在总控写入共享 host / route。

验证与缺口

1. PASS：`node --test apps/web/app/ai-itrade/_components/operating-workspace/operating-workspace.test.mjs apps/web/app/ai-itrade/_components/operating-workspace/ssr.test.mjs apps/web/app/ai-itrade/_components/analysis-decision/analysis-decision.test.mjs`。12 项中 11 通过，1 项 SSR 因缺少本工作区依赖显式跳过。覆盖真实 producer overview、单 asOf、服务端分页、空/未接入、403/401、CID、取消/迟到、身份源码边界、安全 opener 与首次访问/保留选择模型。
2. NOT_RUN：SSR 实际渲染；本工作区没有独立 ts-node / React。SSR 用例已准备好，包含真实 producer 指标、拒绝/CID、空/未接入和首次挂载问数次数。
3. NOT_RUN：`pnpm exec tsc -p apps/web/app/ai-itrade/_components/operating-workspace/tsconfig.json --noEmit --incremental false`，退出 254，`Command "tsc" not found`。
4. NOT_RUN：`pnpm exec eslint apps/web/app/ai-itrade/_components/operating-workspace apps/web/app/ai-itrade/_components/analysis-decision --max-warnings=0`，退出 254，`Command "eslint" not found`。未安装依赖，未借用 root node_modules。Next 本地指南因缺少 `node_modules/next/dist/docs` 同样不可读取；没有变更 Next 路由/API。
5. NOT_REGISTERED：实际导入 taskRegistry 核对 `IT-B23-A` 为 false；未执行或声称 verify:task 通过。`registry.patch` 是可应用的精确候选登记补丁，包含依赖前置、源码/状态/SSR、局部 types/lint；前置会阻止缺 SSR 依赖时把 skip 冒充通过。总控仍须加入实际 HTTP / native 验收，按正式队列确认任务 ID。
6. PASS：候选补丁 reverse/check 与 registry 补丁 apply/check；登记对象语法解析通过。最终差异空白检查见交接工具结果。
7. NOT_RUN：真实 HTTP、1440/390 原生浏览器截图/交互、完整 Web 类型门禁和构建。未启动页面，未提供已运行访问地址；布局与真实性能尚未测量。无数据库/schema、服务端权限、持久日志和后台外壳改动。

补丁与校验和

- `candidate.patch`：16 个源码、样式、测试及测试样本新增文件的精确补丁。SHA-256 `4d3db5b8e5509dafdf7b81cc78babbf253725e3a23d50a1b31e48395b4572b15`。
- `registry.patch`：只供总控审阅和应用，当前共享 registry 未修改。SHA-256 `90a0d5fb6e90485788c3849841dd067fcbf5df8f6bc09804ba2f2e4aa79fd0e7`。
- `candidate-manifest.json`：逐文件 SHA-256、任务/派工与基线。补丁有意排除 HANDOFF.md、candidate.patch、registry.patch、candidate-manifest.json 四种交接产物；这些产物不应批量作为产品源码暂存。
- 候选 SHA：无。独立依赖与正式 registry/验收缺失，不满足合法本地卡片提交条件。总控完成门禁后，正式提交标题必须为 `IT-B23-A 经营工作台与AI分析决策门户`。

总控验收与后续依赖

- 精确应用 candidate.patch，复用原宿主 transport、当前企业、会话键、授权导航和原记录回调；装配工作台与分析门户路由。
- 运行所有本卡用例且 SSR 无 skip，再运行局部 tsc/lint、正式 verify:task 与共享 host 适用门禁。
- 在原已保护运行环境读取真实 overview 和同 asOf、pageSize=20 的四类 details；核对 totals、from 包含/to 排除、Asia/Shanghai、本人/企业可见范围和实际记录导航。用真实 HTTP 验证 401/403、权限撤销与企业切换，不能用测试样本替代。
- 在 1440/390 核对蓝色 shell、卡片、长标题与口径展开无横溢；切 7/30/90、连续切分类、翻页/空页/错误重试；刷新和切企业时旧数据立即消失。
- 分析门户首次进入不挂载问数；访问问数后再切页签应保留原用户输入与历史状态；无点击发起时模型执行和数据库写入仍为 0。验证原 V1 历史/导出合同未改。

Writer 已 STOP；后续只由总控接收、装配和验收。本次没有独立 Review 或负责人接收声明。

## 总控接收附记

原Writer的STOP与当时NOT_RUN保持。总控确认exited/released后精确接收，使用本仓独立依赖补齐实际SSR、strict、lint及正式verify:task；本批真实HTTP与原生功能证据见M-integration.md和忽略B23-native/HTTP记录。候选本身不是负责人验收。
