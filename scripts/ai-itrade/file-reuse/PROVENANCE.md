# 定向来源与许可证边界

候选从业务仓 `579c9b8d34287222ba972056a412aaad5f861406` 的已有能力准备复用。只读 Foundation `224a2d3735ca20579b1fe2603bfb228b07a51c16` 的下列十个文件，经 `git show <sha>:<path>` 读取并与业务工作区文件 bytes 比较，全部一致；无整仓同步、无读取来源环境或私有数据、无来源写入。

| 相同文件路径 | Foundation 文件 SHA-256 |
| --- | --- |
| scripts/file-policy.cjs | 30be5df01aae987ceae7fe5b52bf732d6ac2d41ab371004b00ac3e91457d0ff4 |
| apps/api/src/files/client-files.controller.ts | 0019596500a06c07269424dc5f2d4fb61e8868bc38ffcab716f5ee52b2371782 |
| apps/api/src/files/client-files.service.ts | 6eabf5008132cc7e396cbee428ce805eef4e4137c754d376ba0c432f66cfea9b |
| apps/api/src/files/admin-files.controller.ts | 865f3ef6492eff0ff9bd0d4549ebeb9a18d812a3edb01df318e9f81b0f1d8ddb |
| apps/api/src/files/admin-files.service.ts | bd3f511f15eb1cc1474b2e290ca1c33bc568c856cbf9072d5de63f6f5f7f7a1e |
| apps/api/src/files/file-content.service.ts | 17eaed8c111fef19f54c8b06359918cd69ea96c27bc0720b52d47cc0733393ae |
| apps/api/src/files/local-storage.adapter.ts | 456ba5a29d256f5c4b3b26d00b2d2590cceaf234804643e1a339c48fbd20d246 |
| apps/api/src/files/files.module.ts | bc5cca11e93311e267c121c6658dad6425f5f1b8e7709de70154e549e4cb2ec8 |
| apps/web/app/auth/files/page.tsx | 57278992d435de2e927d4bbc368420a9f85c5daad3a84012e3291d5d1d34d56d |
| apps/web/app/components/admin-files.tsx | 2cd1bbd5707bfb4382b833a2f8299d5781153544b56c13dfacebbe510510c401 |

另外只读核对业务起点的 `apps/api/src/app.module.ts`、`files/{client-files,admin-files}.module.ts`、`files/storage-reader-router.ts`、`menus/{menu-availability,menus}.service.ts`、`common/guards/{admin-authorization,permissions}.guard.ts`、`client-auth/{client-auth.controller,client-auth.security}.ts`、`audit-log/{audit-query.service,audit-redaction}.ts`、`rbac/permissions.service.ts`、`apps/api/prisma/schema.prisma`、`scripts/database/seed.mjs`、`scripts/ai-itrade/{test-config,test-database,test-seed}.mjs`。它们是运行装配、真实 auth/cookie、单一元数据、来源 permission mapping、存储 path 与审计去敏合同的证据，不执行这些 seed/migration。

本目录 planner/runner 参考同一业务起点的 `scripts/ai-itrade/core-management-resources/{resources,plan,runner,main}.mjs` 的固定声明、冲突拒绝、同一管理写锁及表锁语义；没有改变其声明、导出或文件。E runner 直接使用既有 withTestDatabase 的 PG 连接，不新建 Prisma 连接。

来源规则沿用仓库 `docs/governance/SOURCE_PROVENANCE.md`；既有文件与原有许可证声明未被移除/改写。来源记录不是许可证推定、对外分发或包发布授权。
