# IT-005/S4 企业映射存储与数据库约束

2026-11-27 B3，Run `run_ea85fb033593`，Linear865-165，Task `task_f34e57fb23e5`，唯一Writer总控，原dev起点 `924a78d16852847f8299ebbeaa18f2b7398326ad`，无继承修改。用户明确授权本批最小企业映射/归属迁移，只在本项目独立test库执行；不push或部署。Worker A/B的domain与种子目录仍各自独占，当前未集成。

差异：C1.1企业目录/context JSON合同，4个Prisma业务模型及复合FK迁移，真实AIJ会话/Workspace成员repository适配，正式 `IT-005-A` 注册及PG约束探针。企业映射归属ProjectProfile+ClientWorkspace；MemberHome仅显式业务归属，不复制身份/角色/grant；ScopedRecord及Assignment只承载本产品最小记录/归属，不复制审计/模型账本。当前未装配新HTTP/页面，不据此宣称128或111已完成。

总控先校验schema，再用无DB连接的Prisma diff生成SQL并审查。SQL仅新增4表、6索引、8外键，BEGIN/COMMIT原子执行；复合外键绑定project/enterprise/record，RESTRICT禁止任意删除级联。原37迁移保持字节不变。实际写入前及每次迁移helper均查询当前database/current_user/session_user，核验本机Unix Docker、容器/卷及端口归属。

实际目标 `127.0.0.1:55440/ai_itrade_test`，数据库/用户/会话身份均ai_itrade_test，PG16.14。迁移deploy两次均成功，现38项，schema validate/generate通过。新SQL未接触Foundation、其他项目、共享或生产库；本项目服务继续4775/4776。

正式门禁 `env PATH=/opt/homebrew/opt/node@24/bin:$PATH AIJ_VERIFY_WRITER=IT-005-A pnpm verify:task IT-005-A` PASS，最终证据 `.artifacts/verification/IT-005-A/run-QBHGAp/`。包括schema validate、38项checksum账本/status、9项真实PG范围/唯一性/FK、contracts真实构建及API源码/测试typecheck。定向ESLint、diff检查和冻结四原件核验通过。PG探针在两个临时合成Project事务内运行，所有探针写入ROLLBACK，允许种子后安全重跑；首次在已有项目测试通过，随后为避免未来种子唯一键冲突，改为隔离临时项目再正式复跑通过。

repository每请求核对真实ClientAuthSession/MemberUser和tokenVersion，读取活跃项目组织；每个业务企业调用既有WorkspaceContextService.resolve验证真实成员/角色/有效权限，不新建授权实现。快照包含真实Workspace.name；过期身份拒绝。读取数量边界明确，超过窗口503，不静默截断。审计使用既有AuditLog owner，不保存Cookie/Token/密码或记录内容。

本片段CODE_VERIFIED，父111/128仍In Progress。下一步总控接收STOP domain/种子、真实种子重复与归属冲突验证，再装配新受保护目录/context、客户端当前企业与记录，执行三角色A/B范围、伪造ID、失效/撤权、401/403及关联审计。只有各自完整范围通过才Done。批次截止2026-11-28 00:00，23:15冻结扩展，OWNER_CHECK_PENDING。
