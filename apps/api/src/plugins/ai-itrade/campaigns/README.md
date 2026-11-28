# B8 活动草稿候选：总控装配合同

来源为本业务仓 `8ff93eb480c20c3dd3e8660f93968e923bf4ee8b` 的 `marketing-tasks`（严格 DTO、原 ScopedRecord/Assignment）、`marketing-generation`（已保存结果和版本）、`business-access`（身份、权限、事务及原 AuditLog）、原 Client Guard/Origin/异常过滤器；许可和来源继续遵循仓库 SOURCE_PROVENANCE。不复制 Foundation 或模型 owner，不改写原任务/文案历史。本模块没有审核/批准/发布/撤回/公开链接/留资动作，父卡依赖与 188 BLOCKED 保留。

## 必须由总控完成的装配

注册 `CampaignsController` 和 `CampaignsService`，沿用 `ITRADE_BUSINESS_ACCESS` 注入 token。当前原 gate 尚不接受以下 selector；未经装配时必须拒绝，不能用替身绕过：

| event（前缀 marketing-task.） | action | selection |
| --- | --- | --- |
| campaign-create | operate | recordId=body.taskId；不传 create:true |
| campaign-list | view | 无 recordId/campaignId；原 collection admission |
| campaign-read | view | campaignId；由原 gate 解析 parent |
| campaign-update | operate | campaignId；由原 gate 解析 parent |
| campaign-versions | view | campaignId；由原 gate 解析 parent |

原 gate 只对这些固定事件增加 campaignId 语法：同一事务取得可信 project/enterprise 后，仅查询 `campaign.source_record_id`，再用原 Record/Assignment 锁与授权，向 callback 的 scope 注入 `recordId`。单条不得在 parent 授权前读取模板正文；create 必须带原 parent，list 的 SQL 在分页前强制 scope 与 parent ACL。原 gate 操作后重验、审计与 commit 保持原 owner；成功及可可信解析的事务内拒绝均关联 parent。提前 Guard/DTO/401 尚无可信 parent 时只留安全 campaignId/关联 ID，不伪称 parent 已核验。原 audit method 增加 campaign-create=POST、campaign-update=PATCH；拒绝审计不得写文案或来源全文。总控于 msg_9c7374336ead 确认此合同。

API `/api/client/plugins/ai-itrade/campaigns`：GET 列表，POST 创建；GET/PATCH `/:campaignId`；GET `/:campaignId/versions`。GET query 严格 `enterpriseId`，列表和版本另允许 `page`（1..1000000）和 `pageSize`（1..100，默认20）。POST `{enterpriseId,taskId,generationId,resultRevision,idempotencyKey,template:{heading,body,ctaText}}`；PATCH `{enterpriseId,expectedRevision,template}`。模板字段仅纯文本，分别 160/20000/80 字符，嵌套额外字段被拒绝；没有 HTML/CSS/脚本/链接字段。

幂等 unique(project,enterprise,member,key)；key 存服务器 SHA256，payload hash 固定顺序绑定 project/enterprise/member/源 tuple/trim 后三个字段。同 key 同 payload 重试返回原活动当前 head，不另建版本；同 key 换源或文案返回409。创建先 SQL join 原已保存成功 generation/result version/task version + 原 parent ACL；允许显式选旧的已保存结果版本，源任务后续修改不影响旧活动。源全文只取服务器 v.text 并固定快照。PATCH 只更新 head 版本数并 INSERT 新不可变版本；所有写和原成功审计在 gate 同一事务，审计失败不得返回成功。

## SQL 建议（未执行，不是正式迁移）

不新增权限/身份/归属表。总控审查后转成正式迁移和 Prisma 映射，按独占数据库流程验证。以下名称与服务 SQL 精确一致：

```sql
CREATE TABLE ai_itrade_campaign (
  id text PRIMARY KEY CHECK (id ~ '^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$'),
  project_id text NOT NULL,
  enterprise_id text NOT NULL,
  source_record_id text NOT NULL,
  generation_id text NOT NULL,
  result_revision integer NOT NULL CHECK (result_revision BETWEEN 1 AND 1000),
  source_task_revision integer NOT NULL CHECK (source_task_revision > 0),
  source_text text NOT NULL CHECK (length(btrim(source_text)) BETWEEN 1 AND 20000),
  created_by_member_id text NOT NULL REFERENCES member_user(id) ON DELETE RESTRICT,
  synthetic boolean NOT NULL,
  status text NOT NULL DEFAULT 'draft' CHECK (status = 'draft'),
  revision integer NOT NULL CHECK (revision BETWEEN 1 AND 1000),
  idempotency_key text NOT NULL CHECK (idempotency_key ~ '^[a-f0-9]{64}$'),
  request_hash text NOT NULL CHECK (request_hash ~ '^[a-f0-9]{64}$'),
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (project_id,enterprise_id,created_by_member_id,idempotency_key),
  FOREIGN KEY (project_id,enterprise_id,source_record_id)
    REFERENCES ai_itrade_scoped_record(project_id,enterprise_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (generation_id,result_revision)
    REFERENCES ai_itrade_marketing_result_version(generation_id,revision) ON DELETE RESTRICT,
  FOREIGN KEY (source_record_id,source_task_revision)
    REFERENCES ai_itrade_marketing_task_version(record_id,revision) ON DELETE RESTRICT
);
CREATE INDEX ai_itrade_campaign_list_idx ON ai_itrade_campaign
  (project_id,enterprise_id,created_at DESC,id DESC);
CREATE INDEX ai_itrade_campaign_parent_idx ON ai_itrade_campaign
  (project_id,enterprise_id,source_record_id);

CREATE TABLE ai_itrade_campaign_version (
  campaign_id text NOT NULL REFERENCES ai_itrade_campaign(id) ON DELETE RESTRICT,
  revision integer NOT NULL CHECK (revision BETWEEN 1 AND 1000),
  template jsonb NOT NULL CHECK (
    jsonb_typeof(template)='object' AND template ?& ARRAY['heading','body','ctaText']
    AND template - ARRAY['heading','body','ctaText'] = '{}'::jsonb
    AND jsonb_typeof(template->'heading')='string' AND length(btrim(template->>'heading')) BETWEEN 1 AND 160
    AND jsonb_typeof(template->'body')='string' AND length(btrim(template->>'body')) BETWEEN 1 AND 20000
    AND jsonb_typeof(template->'ctaText')='string' AND length(btrim(template->>'ctaText')) BETWEEN 1 AND 80),
  actor_member_id text NOT NULL REFERENCES member_user(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (campaign_id,revision)
);

CREATE FUNCTION ai_itrade_campaign_immutable_version() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'immutable campaign version' USING ERRCODE='55000'; END $$;
CREATE TRIGGER ai_itrade_campaign_immutable_version BEFORE UPDATE OR DELETE OR TRUNCATE ON ai_itrade_campaign_version
  FOR EACH STATEMENT EXECUTE FUNCTION ai_itrade_campaign_immutable_version();

CREATE FUNCTION ai_itrade_campaign_binding() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='INSERT' THEN
    IF NEW.revision<>1 OR NOT EXISTS (
      SELECT 1 FROM ai_itrade_marketing_generation g
      JOIN ai_itrade_marketing_result_version v ON v.generation_id=g.id AND v.revision=NEW.result_revision
        AND v.ai_run_id=g.ai_run_id AND v.prompt_version=g.prompt_version
      JOIN ai_itrade_enterprise e ON e.id=g.enterprise_id AND e.project_id=g.project_id AND e.workspace_id=g.workspace_id
      JOIN ai_itrade_scoped_record r ON r.id=g.record_id AND r.project_id=g.project_id AND r.enterprise_id=g.enterprise_id
      WHERE g.id=NEW.generation_id AND g.record_id=NEW.source_record_id AND g.project_id=NEW.project_id
        AND g.enterprise_id=NEW.enterprise_id AND g.source_revision=NEW.source_task_revision
        AND g.status='succeeded' AND g.result_revision>=v.revision AND v.text=NEW.source_text
        AND e.synthetic=NEW.synthetic AND r.kind='marketing-task' AND r.status='active') THEN
      RAISE EXCEPTION 'invalid saved campaign source' USING ERRCODE='23514';
    END IF;
  ELSIF (to_jsonb(NEW)-ARRAY['revision','updated_at']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['revision','updated_at'])
    OR NEW.revision<>OLD.revision+1 THEN
    RAISE EXCEPTION 'immutable campaign binding' USING ERRCODE='55000';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER ai_itrade_campaign_binding BEFORE INSERT OR UPDATE ON ai_itrade_campaign
  FOR EACH ROW EXECUTE FUNCTION ai_itrade_campaign_binding();

CREATE FUNCTION ai_itrade_campaign_retain() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'retain campaign origin and idempotency' USING ERRCODE='55000'; END $$;
CREATE TRIGGER ai_itrade_campaign_retain BEFORE DELETE OR TRUNCATE ON ai_itrade_campaign
  FOR EACH STATEMENT EXECUTE FUNCTION ai_itrade_campaign_retain();

CREATE FUNCTION ai_itrade_campaign_head() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE cid text; head integer; n integer; hi integer;
BEGIN
  IF TG_TABLE_NAME='ai_itrade_campaign' THEN cid:=NEW.id; ELSE cid:=NEW.campaign_id; END IF;
  SELECT revision INTO STRICT head FROM ai_itrade_campaign WHERE id=cid;
  SELECT count(*)::integer,COALESCE(max(revision),0) INTO n,hi FROM ai_itrade_campaign_version WHERE campaign_id=cid;
  IF n<>head OR hi<>head THEN RAISE EXCEPTION 'campaign head mismatch' USING ERRCODE='23514'; END IF;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER ai_itrade_campaign_head AFTER INSERT OR UPDATE ON ai_itrade_campaign
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION ai_itrade_campaign_head();
CREATE CONSTRAINT TRIGGER ai_itrade_campaign_version_head AFTER INSERT ON ai_itrade_campaign_version
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION ai_itrade_campaign_head();
```

## Web 宿主合同与待验

`createCampaignApi(clientApi, originalSideEffectFence, originalRevalidate)` 复用宿主 ClientApi/CSRF 和旧响应 fence。`CampaignWorkbench({api,identityKey,enterprise,permissions:{view,operate},sources,sourceStatus})` 的 sources 必须来自宿主有权任务及真实已保存成功结果：`{taskId,generationId,resultRevision,label,text,synthetic}`。没有自造源列表或静态授权菜单；宿主如使用分页需在任务/结果选择器中提供完整可选范围，而非把第一页冒充全部。身份键必须随真实会话变化，企业/身份变化 key 卸载旧 controller；原 fence 也必须先失效再启用。权限变化不卸载编辑器，服务器仍逐次授权。

标准模板是固定 React 布局，所有文案走文本插值；私有模板及历史不会生成链接/下载/发布/提交。历史切换禁写；409 重读保留输入并更新服务器 expectedRevision，明确核对后再保存；未知创建结果冻结原 payload/key 供重试（即便源列表刷新移除此选项也能重试并获得服务器拒绝）；未保存草稿禁止切换活动以免丢失。需要换来源时可显式“保留文案另建草稿”，只携带人工文案并重新选有权已保存版本，不改旧活动引用。无 localStorage。刷新/重登后从列表打开服务器活动及历史；未保存本地编辑不承诺跨刷新保存。

本目录仅候选；未注册公共 module/routes/权限、未执行 SQL、未启动端口。总控必须在真实隔离数据库验证事务/审计回滚、并发幂等、409、撤权/停用/跨企业/跨用户拒绝；再接真实 API，验 1440/390、键盘/空/加载/失败/只读、刷新/重登恢复后方可接收。替身测试不能作为这些真实证据。
