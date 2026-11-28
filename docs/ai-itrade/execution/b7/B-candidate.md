# IT-B7-B AI营销文案生成与结果版本完整闭环

候选 Writer：B7-B；Task `task_ae2da4cc3372` / Dispatch `ctx_aea4438c3d47` / Run `run_ea85fb033593`。注册 Worktree `/Users/lei/orca/workspaces/aij-itrade/ITRADE-B7-MARKETING-GENERATION`，分支 `weiyang86/ITRADE-B7-MARKETING-GENERATION`；起点 `e019fda911850b493007611dce27e122fbf95e6b`。正式卡 865-183，依赖 182/180 保持；不代表 141/142/112/113 父卡完成。

## 待总控审核的最小增量 SQL（未执行）

两张业务表，无 B6 draft/task/原版本列变更，无 AI 执行、用量或成本镜像。`workspace_id` 和 `requester_member_id` 只是原 AiAgentRun 来源 FK 指针，不作为身份真值；scope 永远来自原 gate。保留原 scoped record、task version、assignment 和 AI run 原 owner。以下 SQL 供 root 转正式 Prisma schema/migration 并在受保护测试库验证；此候选没有数据库连接或 SQL 执行授权。

```sql
CREATE TABLE ai_itrade_marketing_generation (
  id text PRIMARY KEY,
  project_id text NOT NULL,
  enterprise_id text NOT NULL,
  workspace_id text NOT NULL REFERENCES client_workspace(id) ON DELETE RESTRICT,
  record_id text NOT NULL,
  source_revision integer NOT NULL CHECK (source_revision > 0),
  requester_member_id text NOT NULL REFERENCES member_user(id) ON DELETE RESTRICT,
  language text NOT NULL CHECK (language IN ('中文','英语','印尼语','泰语','越南语','阿拉伯语','西班牙语','葡萄牙语')),
  idempotency_key text NOT NULL UNIQUE CHECK (idempotency_key ~ '^[a-f0-9]{64}$'),
  prompt_version text NOT NULL CHECK (prompt_version = 'itrade-marketing-copy/v1'),
  ai_run_id text UNIQUE,
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','running','succeeded','failed')),
  result_revision integer NOT NULL DEFAULT 0 CHECK (result_revision BETWEEN 0 AND 1000),
  error_code text CHECK (error_code = 'MODEL_FAILED'),
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (project_id,enterprise_id,record_id)
    REFERENCES ai_itrade_scoped_record(project_id,enterprise_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (record_id,source_revision)
    REFERENCES ai_itrade_marketing_task_version(record_id,revision) ON DELETE RESTRICT,
  FOREIGN KEY (ai_run_id,project_id,workspace_id,requester_member_id)
    REFERENCES ai_agent_run(id,project_id,workspace_id,member_id) ON DELETE RESTRICT,
  UNIQUE (id,ai_run_id,prompt_version),
  CHECK ((status='succeeded' AND result_revision>0 AND ai_run_id IS NOT NULL AND error_code IS NULL)
    OR (status='queued' AND result_revision=0 AND error_code IS NULL)
    OR (status='running' AND result_revision=0 AND ai_run_id IS NOT NULL AND error_code IS NULL)
    OR (status='failed' AND result_revision=0 AND ai_run_id IS NOT NULL AND error_code IS NOT NULL AND error_code='MODEL_FAILED'))
);
CREATE INDEX ai_itrade_marketing_generation_history_idx
  ON ai_itrade_marketing_generation(project_id,enterprise_id,record_id,created_at DESC,id DESC);

CREATE TABLE ai_itrade_marketing_result_version (
  generation_id text NOT NULL REFERENCES ai_itrade_marketing_generation(id) ON DELETE RESTRICT,
  revision integer NOT NULL CHECK (revision BETWEEN 1 AND 1000),
  text text NOT NULL CHECK (length(btrim(text)) BETWEEN 1 AND 20000),
  origin text NOT NULL CHECK ((origin='generated' AND revision=1) OR (origin='edited' AND revision>1)),
  actor_member_id text NOT NULL REFERENCES member_user(id) ON DELETE RESTRICT,
  ai_run_id text NOT NULL,
  prompt_version text NOT NULL CHECK (prompt_version = 'itrade-marketing-copy/v1'),
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (generation_id,revision),
  FOREIGN KEY (generation_id,ai_run_id,prompt_version)
    REFERENCES ai_itrade_marketing_generation(id,ai_run_id,prompt_version) ON DELETE RESTRICT
);

CREATE FUNCTION ai_itrade_marketing_result_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'immutable marketing result version' USING ERRCODE='55000'; END $$;
CREATE TRIGGER ai_itrade_marketing_result_immutable
  BEFORE UPDATE OR DELETE OR TRUNCATE ON ai_itrade_marketing_result_version
  FOR EACH STATEMENT EXECUTE FUNCTION ai_itrade_marketing_result_immutable();

CREATE FUNCTION ai_itrade_marketing_generation_identity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF ROW(NEW.id,NEW.project_id,NEW.enterprise_id,NEW.workspace_id,NEW.record_id,NEW.source_revision,
         NEW.requester_member_id,NEW.language,NEW.idempotency_key,NEW.prompt_version,NEW.created_at)
     IS DISTINCT FROM ROW(OLD.id,OLD.project_id,OLD.enterprise_id,OLD.workspace_id,OLD.record_id,OLD.source_revision,
         OLD.requester_member_id,OLD.language,OLD.idempotency_key,OLD.prompt_version,OLD.created_at)
    OR (OLD.ai_run_id IS NOT NULL AND NEW.ai_run_id IS DISTINCT FROM OLD.ai_run_id)
    OR (OLD.status IN ('succeeded','failed') AND NEW.status<>OLD.status)
    OR (OLD.status='running' AND NEW.status='queued')
    OR NEW.result_revision<OLD.result_revision OR NEW.result_revision>OLD.result_revision+1 THEN
    RAISE EXCEPTION 'immutable marketing generation binding' USING ERRCODE='55000';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER ai_itrade_marketing_generation_identity BEFORE UPDATE ON ai_itrade_marketing_generation
  FOR EACH ROW EXECUTE FUNCTION ai_itrade_marketing_generation_identity();

CREATE FUNCTION ai_itrade_marketing_generation_no_delete() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'retain marketing generation idempotency and origin' USING ERRCODE='55000'; END $$;
CREATE TRIGGER ai_itrade_marketing_generation_no_delete BEFORE DELETE OR TRUNCATE ON ai_itrade_marketing_generation
  FOR EACH STATEMENT EXECUTE FUNCTION ai_itrade_marketing_generation_no_delete();

-- Deferred head check supports both settle(update head then insert) and review(insert then update head).
CREATE FUNCTION ai_itrade_marketing_result_head() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE gid text; g ai_itrade_marketing_generation%ROWTYPE; n integer; hi integer;
BEGIN
  IF TG_TABLE_NAME='ai_itrade_marketing_generation' THEN gid:=NEW.id; ELSE gid:=NEW.generation_id; END IF;
  SELECT * INTO STRICT g FROM ai_itrade_marketing_generation WHERE id=gid;
  SELECT count(*)::integer,COALESCE(max(revision),0) INTO n,hi FROM ai_itrade_marketing_result_version WHERE generation_id=gid;
  IF n<>g.result_revision OR hi<>g.result_revision
    OR EXISTS(SELECT 1 FROM ai_itrade_marketing_result_version v WHERE v.generation_id=gid
      AND (v.actor_member_id<>g.requester_member_id OR v.ai_run_id<>g.ai_run_id OR v.prompt_version<>g.prompt_version)) THEN
    RAISE EXCEPTION 'marketing result head mismatch' USING ERRCODE='23514';
  END IF;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER ai_itrade_marketing_generation_head AFTER INSERT OR UPDATE ON ai_itrade_marketing_generation
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION ai_itrade_marketing_result_head();
CREATE CONSTRAINT TRIGGER ai_itrade_marketing_result_head AFTER INSERT ON ai_itrade_marketing_result_version
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION ai_itrade_marketing_result_head();
```

`ai_run_origin_scope_uq` 已存在基线 AiAgentRun，使用其 `(id,project_id,workspace_id,member_id)` 唯一键。幂等键为 SHA256(JSON tuple `[projectId,enterpriseId,recordId,memberId,sourceRevision,userRequestKey]`)，同 key 的语言冲突 409；用户显式重新生成才换 key。唯一键引用源版本，业务请求 id 不新增 ScopedRecord，不复制归属。服务与 SQL 都拒绝结果版本覆写；FK 保留原 AI 来源，原 owner 可以照常清理运行输出但不可误删来源。

## 总控公共接线清单

- 原 module 注册新 Controller/Service 和 A 的 `ITRADE_MARKETING_MODEL` provider，沿用原 `ITRADE_BUSINESS_ACCESS`。
- 原 gate 追加固定 `marketing-task.generation-request/refresh/settle` → operate，`marketing-task.generation-list/read` → view，`marketing-task.result-update` → operate，`marketing-task.result-export` → export。所有事件需要原任务 recordId，不允许 create；原固定安全 AuditLog metadata 不加正文。
- 原 Web 宿主以同一 `SideEffectFence` 创建 `createMarketingGenerationApi(clientApi,fence,accessDenied)`，第三参复用原宿主 revalidate；`MarketingTasksPanel generation={{api,onExport}}`，onExport 使用 `deliverMarketingResultExport(fence,value)`。保留已有 B6 脱敏错误、重验、草稿和 sink fence；真实拒绝清除新增结果状态，旧代际取消不伪造 401。
- 宿主 `BusinessWorkspaceHost` 的营销说明当前仍为“模型生成未接入”，root 真实接线验证后应一并更新；本候选仅调整允许目录内的工作台说明，未越界改公共宿主。
- 原 verify registry/正式执行记录/队列由总控更新，数据库节点与真实 HTTP/页面/AI 联调由总控独占。

## 候选验证与交付状态

状态：`CANDIDATE_TARGET_VERIFIED / ROOT_INTEGRATION_PENDING`。候选 SHA 以本任务 worker_done 回执中的完整 SHA 为准；提交标题逐字 `IT-B7-B AI营销文案生成与结果版本完整闭环`。已完成同一 Writer 自查，不冒充独立 Review 或正式 verify。

复用核对：B6 `docs/ai-itrade/execution/IT-018-B-integration.md`、`IT-007-A-integration.md`，以及基线的 `marketing-tasks/{business-access.port.ts,marketing-tasks.dto.ts,marketing-tasks.service.ts,marketing-tasks.controller.ts}`、原 `business-access.service.ts` 和 `_host/side-effect-fence.ts`。原任务管理/保存/版本/授权/审计均已有，不重建；新增代码只补业务结果及事务外模型编排。未读取或改写原 Foundation 工作目录。

精确 diff 共 16 文件，全部在允许写入范围：

| 路径 | 差异 |
| --- | --- |
| `apps/api/src/plugins/ai-itrade/marketing-generation/model.port.ts` | 冻结 DI 字符串、context/input/result 类型及 promptVersion；只有结构端口 |
| `apps/api/src/plugins/ai-itrade/marketing-generation/marketing-generation.dto.ts` | 严格提交/审阅 DTO 与投影结果类型，不接收客户端 owner/run/模型正文 |
| `apps/api/src/plugins/ai-itrade/marketing-generation/marketing-generation.service.ts` | 源版本读取、幂等请求、双 gate 编排、可信 run 绑定、历史/结果追加/独立选定版本导出 |
| `apps/api/src/plugins/ai-itrade/marketing-generation/marketing-generation.controller.ts` | 6 个独立接口，原 Guard/Origin/过滤器/no-store |
| `apps/api/src/plugins/ai-itrade/marketing-generation/marketing-generation.test.ts` | 15 个 fake-port/SQL 合同/审计围栏/并发交错目标测试 |
| `apps/api/src/plugins/ai-itrade/marketing-generation/tsconfig.json` | 局部 strict 检查入口 |
| `apps/api/src/plugins/ai-itrade/marketing-generation/README.md` | DI、API、白名单及原宿主接入合同 |
| `apps/web/app/ai-itrade/_components/marketing-workbench/marketing-generation-api.ts` | 原 SDK 适配、所有响应代际校验与一次性导出 sink；真实拒绝触发原重验 |
| `apps/web/app/ai-itrade/_components/marketing-workbench/marketing-generation-state.ts` | 服务端历史恢复、明确状态/重试/审阅/冲突/选定版本导出，无乐观假结果 |
| `apps/web/app/ai-itrade/_components/marketing-workbench/marketing-generation-panel.tsx` | 受控文案结果区，原工作台样式/原生键盘控件，身份/企业/源版本/权限改变清除结果状态 |
| `apps/web/app/ai-itrade/_components/marketing-workbench/marketing-generation.test.mjs` | 21 个交互、键盘原生控件、文本转义、空/加载/失败/只读/冲突/失效响应/下载测试 |
| `apps/web/app/ai-itrade/_components/marketing-workbench/marketing-tasks-panel.tsx` | 可选 generation prop；直接复用现有保存 task/dirty/sessionKey，源任务忙时阻止新生成与结果保存，保留结果编辑区挂载 |
| `apps/web/app/ai-itrade/_components/marketing-workbench/marketing-workbench.tsx` | 接入 copy 后显示准确说明；原未接入方案/发布等仍禁用 |
| `apps/web/app/ai-itrade/_components/marketing-workbench/types.ts` | 增量可选 copyGenerationAvailable，不修改 B6 draft |
| `apps/web/app/ai-itrade/_components/marketing-workbench/marketing-workbench.module.css` | 结果区双栏与 640px 以下单栏、长文本 textarea 局部样式，无全局样式 |
| `docs/ai-itrade/execution/b7/B-candidate.md` | 本候选记录和未执行 SQL 建议 |

数据库/接口/页面/权限/日志影响：未写数据库，新增两表建议由 root 执行；现有表无列差异。新增独立 API，需 root module/固定事件装配后才能运行。页面仅扩展可选组件，公共宿主/路由/菜单未改；企业/身份/归属来自原 owner。权限继续 view/operate/export，生成及结果写入前重验 operate，导出独立 export；审计继续原 AuditLog，同事务且不含 prompt/生成全文/usage/cost。请求只有业务状态与 run FK，不建立 AI 执行或用量成本账本。

最终通过命令（Node `v24.21.0`，本 Worktree 独立依赖）：

```sh
pnpm --filter @aij/api exec node --test -r ts-node/register src/plugins/ai-itrade/marketing-generation/marketing-generation.test.ts
# PASS 15/15；端口为 fake，不是实际模型联调或真实数据库证明
pnpm --filter @aij/web exec node --test app/ai-itrade/_components/marketing-workbench/marketing-generation.test.mjs app/ai-itrade/_components/marketing-workbench/marketing-tasks.test.mjs app/ai-itrade/_components/marketing-workbench/marketing-workbench.test.mjs
# PASS 43/43 = 新增 21 + B6 已有 22
pnpm --filter @aij/api exec tsc -p src/plugins/ai-itrade/marketing-generation/tsconfig.json --noEmit
# PASS，继承 strict:true
pnpm --filter @aij/web exec tsc -p app/ai-itrade/_components/marketing-workbench/tsconfig.json --noEmit
# PASS，继承 strict:true
pnpm exec eslint apps/api/src/plugins/ai-itrade/marketing-generation apps/web/app/ai-itrade/_components/marketing-workbench --max-warnings=0
# PASS
git diff --check
# PASS
```

依赖准备 `pnpm install --offline --frozen-lockfile --ignore-scripts` 通过，未改锁/manifest；`pnpm --filter @aij/api prisma:generate` 通过且脚本明确不连接数据库、不读取环境文件。首次 API 测试 13/14，唯一失败是测试把同步 DTO 拒绝误用 `assert.rejects`；改为 `assert.throws` 后通过，后续增加交错测试为 15/15。代码自查补齐 workspace 来源指针、输出快照、running 不回退、终态不重复追加、恢复后的新请求 key、真实拒绝与旧代际取消分流、源任务忙时的 UI 防并发；以上均在最终门禁覆盖范围。Git 读取持续提示共享对象库既有 AppleDouble `._pack-*.idx non-monotonic index`，实际命令可成功；未改共享 Git 对象。

尚未运行/剩余：正式 `verify:task`、完整宿主类型/构建、root 的真实 HTTP/PG、A 模型端口真实联调与真实 AI 调用；任何页面地址均未由本候选启动。1440/390 仅验证组件布局规则/文本控件，不冒充浏览器实测；实际窗口、Tab/Enter/Escape、跨账号时序、原通用 AI 路由私有结果围栏、迁移与数据库约束均由 root 串行验收。SQL 文本需 root 审核并转正式 schema/migration，未以 fake port 或预览冒充运行完成。候选无等待 A 的席位阻塞，root 接收依赖为 B6 IT-018-B/IT-007-A 与 A 的 182 实际集成 Task，再追加本卡正式 registry/队列/执行记录；本 Worker 不修改这些公共范围。

人工验收建议（root 完成公共装配和受保护测试库准备后）：

1. 原 AIJ 会话进入授权企业，保存一条含多种语言的真实任务；选择保存语言生成单份文案。确认 request 在模型等待前已提交，无长事务持锁；双击或不确定响应后的原 key 重试只有原 AI owner 的同一执行。
2. 查看 queued/running/明确失败状态并恢复；明确模型失败后重新生成新请求。成功后审阅文本，保存为结果版本 2，原版本 1 不变；刷新/退出重登后从服务器历史恢复。
3. 选择结果版本 1，以 export 权限导出准确旧文本和原源 revision；无 export 账号拒绝。编辑区未保存文字不进入导出；审计故障时保存/版本回滚，导出无正文或下载动作。
4. 跨企业/用户/伪造 ID、失效成员/邮箱/撤权/停用/匿名均按原 gate 拒绝；普通用户 SQL 只看原任务本人/明确分派范围。模型执行后、业务写回前撤权或编辑源任务时，原 AI fact 保留，但业务结果拒绝，不将旧源结果标为新源。
5. 1440/390 检查结果区长文本无横向溢出，Tab/Enter/Escape 与焦点顺序正常；在加载、导出和保存期间切换身份/企业/源版本，旧响应/下载不能进入新页面。内部重验取消不显示伪 401，也不清除 B6 草稿。

Writer 交接：**STOP / released**，本地候选提交后不继续写入，不 push、不改 dev、不改数据库/公共装配。root 可精确接收本候选；正式 CODE_VERIFIED、OWNER_CHECK_PENDING 与批次出口由总控在真实联调和正式门禁后记录。
