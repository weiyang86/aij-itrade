# IT-B19-Q / Issue 865-269 工具交接

Task `task_d3a0305443ee`，Dispatch `ctx_ace38a7ce3f3`，起始 SHA `a05226ec61df6af56022a08a4881e4d2081acd2a`。仅新增本前缀下工具；未改业务、依赖、registry、环境或数据库。没有读取凭据或真实请求模型。STOP 后由 root 串行接收。

## 入口与证据

- `b19-correction-contract.mjs`：调用 D 的真实 `correctionWire`、`correctionDto`、生产 source 方法、真实 decoder、SDK、API、原统一 envelope 工厂；fetch 为进程内测试传输，owner 为 source 投影测试替身。它证明传输与解码合同，不证明鉴权、事务或真实 HTTP。
- `b19-correction-http.mjs`：默认只输出 `NOT_RUN`，不加载配置或 runner。只有 root 显式 `--execute` 才调用原 `createB9TestHttp`、`withTestDatabase` 和精确 CID 审计故障工具。凭据只在原 runner 内加载，工具不复制或输出配置值；失败输出仅含阶段与错误类型。
- `b19-correction-assertions.mjs`：额外的严格 shape/计数/准确版本断言，不能代替生产 decoder。

root 集成后，在原主仓运行：

```sh
node scripts/ai-itrade/b19-correction-contract.mjs
node scripts/ai-itrade/b19-correction-http.mjs --execute
```

分离源码预集成检查支持 `--source-root`（原主仓与既有依赖）、`--server-root`、`--client-root`；后二者默认相同，未设置则均为 source root。Worker 仅运行了 contract 与 HTTP 默认模式，绝未运行 `--execute`。

真实出口固定为 `.artifacts/itrade-test/B19-corrections-http.json`，含 `status`、原 `h.requests`（每条 `pass`）、`checks:[{name,status}]`、cleanup、`temporaryFaultsRemoved`、`temporaryPermissionsExactlyRestored`、`syntheticDocumentStateRestored`。页面引用保存于原 private fixture directory 的 `B19-corrections-reference.json`（通过 `h.persist`），含 batchId、invalid rowId、成功 attemptId、合成输入与尚未修正 rowId；无凭据。

## 验收覆盖

原 CSV 批次 7 invalid + 1 imported；invalid 没有原正文/来源；成功原行拒绝修正；失败尝试、正确修正、同 key 重放、不同输入 409、成功后 409；三次耗尽与耗尽后旧 key 重放；不同 key/CAS 并发一胜一 409、同 key 并发仅一条；原 owner 内容去重；准确文档/版本/SHA256 与重新登录重读；匿名、跨企业、跨用户、无 manage、当前撤 manage、无 operate 拒绝；原 Gate 审计失败时尝试/文档/版本/成功审计全部回滚；停用原资料后 detail/replay/source 拒绝。原 batch 与全体原 row 的全部列以 canonical SQL JSON 文本前后逐字比较，原计数不变，修正次数单列。

临时 grant 仅软删除已有授权并按原 updated_at 与 marker 精确恢复，不新增授权。仅本次新建合成文档通过原 owner 切为 inactive 再恢复 active；此操作按原 owner 合同追加版本，不能表述为版本历史未变。临时权限与审计故障均需报告恢复结果。并发请求只使用原独立测试库，root 独占执行。

## 已运行检查与边界

2026-12-01 20:22 CST：对 D 候选目录的生产源码执行进程内 contract，5 组检查 PASS（serializer/decoder、原 DTO、生产 source/哈希、坏响应拒绝、实际 SDK/API/envelope/fence）。`node --check` 三个 mjs PASS；HTTP 默认模式准确 NOT_RUN；`git diff --check` PASS。ts-node 报 Node fs.Stats 弃用警告，不影响检查。

真实 HTTP / DB / 页面均 NOT_RUN，由 root 完成。正式 `verify:task` ID `IT-004-U` 与注册表由 root 处理，Worker 未运行正式卡验证、未提交，不能视为业务验收通过。root 还应验证删除原资料及请求进行中的撤权竞态；本工具覆盖逐请求撤权、source inactive 与原 Gate 同 tx 审计回滚。未新增模型调用。

交付差异为本目录四个新文件，可定向复制/抽取至原 dev 后运行正式门禁；不存在继承差异。下一依赖为 root 接收 D 的业务实现/装配/迁移并确认独立测试服务后执行真实工具；B18 原父卡依赖保持。Writer 明确 STOP，无后续写入。
