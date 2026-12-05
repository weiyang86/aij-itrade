# IT-059-B / IT-B37-B 贸易资料导入百分比进度优化

候选交付，供根串行集成；不是正式 registry / `verify:task` 或负责人验收结论。

- 基线：`61bc282d2c6f76331ab73f2ead41a39b858b9457`；起始工作区干净。
- Writer：注册 Orca Worktree `/Users/lei/orca/workspaces/aij-itrade/b37-upload-progress`，分支 `weiyang86/b37-upload-progress`。
- Task：`task_3963c1a710af`；Dispatch：`ctx_1bc68d7ce6eb`。
- 根只读合同：`docs/ai-itrade/execution/BATCH-20261205-B37.md`，固定候选提交标题 `IT-B37-B 贸易资料导入百分比进度优化`。
- 2026-12-05，预算 1.5 有效小时内完成；独立安装依赖，未复制凭据、根 node_modules 或上传目录。

## 复用证据与改动

核对基线原 `packages/sdk/src/client-upload.ts` 的 `xhr.upload.onprogress`：以 `e.loaded / e.total` 报告 multipart 字节，未知总量传 null，100% 发送与 HTTP 响应独立；原 `_host/trade-documents-api.ts` 的 `uploadBusinessFile` 已透传 `onUploadProgress` 和 signal。这两个文件只读，无 SDK / 宿主源码缺陷或额外适配请求。

| 路径（相对 `apps/web/app/ai-itrade/_components/`） | 实际差异 |
| --- | --- |
| `ai-progress/file-upload-progress.tsx` | 复用原组件，增加准备、传输、服务器确认、失败/取消、文件大小/发送字节及后续业务阶段说明；保留原单 progress 参数用法 |
| `ai-progress/ai-progress.module.css` | 仅追加 `upload*` 专属类，沿用 `#166bd2 / #173b64 / #edf5ff` 和原字体；不修改原 AiProgress 规则 |
| `trade-workbench/documents-types.ts` | 新增内存展示类型 `TradeUploadAttempt`，不改上传 owner 合同 |
| `trade-workbench/documents-model.ts` | 当前文件与上传阶段，响应成功后保留进度；失败/取消区别于成功，代际围栏阻止晚到回调；新建/移除/放弃/换记录/401 清理旧文件展示；旧请求结束不会拆掉新请求的 AbortController |
| `trade-workbench/trade-documents-panel.tsx` | 从页面上方 documentStatus 移出进度，装配真实上传、关联保存、PDF 提取状态；只用已保存的来源文本判断“来源文本已保存” |
| `trade-workbench/trade-workbench.tsx`、`types.ts` | 增加纯展示插槽，放在文件选择区下方、当前文件列表上方；来源锁定后继续显示 |
| `trade-workbench/trade-documents.test.mjs`、`b35-workflow.test.mjs` | 增补/更新明确标注合成事件的状态、位置及拒绝回归 |

## 状态语义

| 真实前提 | 显示 |
| --- | --- |
| 尚未选择 / 发起请求 / SDK 初始零字节事件 | 准备 0%，文件名/大小（已选择时） |
| 浏览器报告可计算总量 | `floor(loaded / total * 100)`，范围 0–100；显示发送字节，不用文件大小充当 multipart 总量 |
| 发送字节 100%，响应未返回 | 文件已发送 100%，等待服务器确认；没有 pendingFile、关联保存或提取成功 |
| 总量未知且已有发送字节 | “—”及总字节数未知，原生不定进度条，不显示编造的数字百分比 |
| 上传响应已成功 | 上传已确认、待关联当前企业；保留最后真实字节信息；没有可计算的完整 100% 事件时显示“已上传”，进度条表示服务器确认完成而非新造字节比例 |
| 显式保存 / PDF 提取 | 分别显示正在保存资料关联、正在提取并保存 PDF 原文；成功状态来自原 API 响应 |
| 失败 / 中止 | 保留最后发送状态并明确尚未确认成功；不会由发送 100% 推断成功 |

原 pendingFile、来源锁、移除、显式保存和显式提取操作保留。不会自动解析、OCR、识别、分析或调用 AI；没有改动文件存储/费用 owner。

## 验证

全部命令在候选独立工作区执行，Node `v24.21.0` / pnpm `10.0.0`。

```sh
pnpm install --frozen-lockfile --ignore-scripts
pnpm --filter @aij/contracts build
pnpm --filter @aij/sdk build
node --test apps/web/app/ai-itrade/_components/trade-workbench/trade-documents.test.mjs apps/web/app/ai-itrade/_components/trade-workbench/trade-workbench.test.mjs apps/web/app/ai-itrade/_components/trade-workbench/b35-workflow.test.mjs packages/sdk/test/client-upload.test.mjs
pnpm exec tsc --project apps/web/app/ai-itrade/_components/trade-workbench/tsconfig.json --noEmit
pnpm exec eslint apps/web/app/ai-itrade/_components/ai-progress/file-upload-progress.tsx apps/web/app/ai-itrade/_components/trade-workbench/documents-model.ts apps/web/app/ai-itrade/_components/trade-workbench/documents-types.ts apps/web/app/ai-itrade/_components/trade-workbench/trade-documents-panel.tsx apps/web/app/ai-itrade/_components/trade-workbench/trade-workbench.tsx apps/web/app/ai-itrade/_components/trade-workbench/types.ts apps/web/app/ai-itrade/_components/trade-workbench/trade-documents.test.mjs apps/web/app/ai-itrade/_components/trade-workbench/b35-workflow.test.mjs --max-warnings=0
git diff --check
```

结果：安装 PASS；目标回归 **55/55 PASS**；范围类型 PASS；改动 lint PASS（0 warnings）；diff 检查 PASS。初次范围类型因新工作区没有 `@aij/sdk` 声明产物失败，直接构建 SDK 又因 contracts 声明缺失失败；按 contracts → SDK 顺序完成本地轻量声明/运行包构建后已消除，无源码改动。未执行原 API/Web 或重型构建。

新增有意义覆盖：准备 0%、SDK 零字节启动、合成 37%、发送 100% 但 HTTP 尚未完成、上传响应后持续显示与显式关联保存、100% 后 403/503/非 active 文件拒绝、中止/换选择/换企业与晚到事件、未知总量不拿文件大小作分母、PDF 提取等待及失败仍可复用上传文件、未保存人工文本不能声称来源已保存。原 XHR cookie/header/abort 回归通过。

## 合成视觉检查（不是真实网络验收）

通过 Orca CLI，使用原 TradeDocumentsView、Session、FileUploadProgress 与当前 CSS 的静态服务渲染，只注入明确标记的合成字节事件。桌面 1440×1000、手机 390×844 均检查了选择区附近的 37% 展示；文件名可换行，数字和进度条清楚，document/body 无横向溢出；另读取了发送 100% 等待响应的可访问性树。

- 桌面截图：`/var/folders/fr/kb9f9wm136b_m4wtc2g52zsh0000gn/T/orca-browser-screenshots/72e98ded-91f6-43ea-8d45-3201ceb242f4-screenshot.png`。
- 手机截图：`/var/folders/fr/kb9f9wm136b_m4wtc2g52zsh0000gn/T/orca-browser-screenshots/1be882b1-672a-488d-be22-a0af69c9566e-screenshot.png`。
- 合成服务仅曾运行于 `http://127.0.0.1:57422`，已关闭该预览服务和自建浏览器页；没有启动或宣称已运行真实产品访问地址。

## 根接收与人工验收

应用差异仅上述白名单及本记录；数据库/schema/迁移/API/认证/权限/日志/SDK/宿主/营销/registry/依赖与锁文件均无源码差异，新增付费调用 0。范围内无未实现项或硬阻塞。

根需接收本候选精确提交，维护正式 registry 并执行 `verify:task` 和适用集成门禁，在原已核验隔离宿主做真实 HTTP、成功/拒绝与页面验收及最终推送；业务展示插槽已完整接线，无新增宿主 API 要求。建议人工按以下顺序确认：

1. 授权企业进入贸易文档 → 导入资料 → 选择文档，选择区下方初始 0%，选择合成文件后显示该文件名称。
2. 以真实上传检查浏览器实际提供的进度；发送 100% 到响应间仍显示等待确认，响应成功后显示待关联且状态保留。小文件可能直接跳到 100%，不得要求伪造中间数值。
3. 明确保存与 PDF 提取各自检查等待/响应阶段；刷新后已保存记录仍显示关联和来源文本状态，不能自动发起模型。
4. 断网/拒绝/中止、切企业、移除后新选择检查不得出现错误的上传或关联成功，旧响应不得污染新选择；未知总量使用合成测试补充证据，不冒充真实限速结果。

Writer 在候选本地提交并确认 clean 后 STOP，不 push、不写根正式队列，不继续其他卡；后续仅由根串行接收。候选提交 SHA 由 worker_done 回传，最终状态仍待根集成与 OWNER_CHECK_PENDING。

根接续：STOP/clean后精确接收候选`fe9ae8119c486b327d82d3991f8eb54248180090`，根仅将原生AbortError上传提示限制到上传操作并补非上传中止回归。IT-059-B `run-s973vz`、M `run-M0P0KM`正式PASS。真实SDK可信字节事件1603/1603、DOM发送100%等待确认、响应后100%待关联、明确提取保存后已有来源文本、原401/403均已验；一份合成FileAsset与PDF记录、0新AI调用，未知总量/37%/失败/晚到仍明确为合成回归。18张最终真实桌面/手机截图逐张检查；根CODE_VERIFIED/OWNER_CHECK_PENDING，详见[B37记录](../BATCH-20261205-B37.md)。
