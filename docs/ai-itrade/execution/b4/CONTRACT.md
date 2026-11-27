# B4 最小合同与写入边界

2026-11-28 00:20 Asia/Shanghai开工，04:00截止。Run run_ea85fb033593；业务dev起点260e8f3d137af3ecb134a70e81b67e3ee507bb82；Foundation只读224a2d3735ca20579b1fe2603bfb228b07a51c16。B3所有实际Writer已STOP/exited/released，两个terminal_create旧失败记录不作存活推断。当前终端清点254/256，仅两个空闲席位：优先A/B，C候补，D由总控限时只读核验；不关闭其他项目终端。

## 允许路径

- 865-169 / A：仅新 `apps/web/app/components/itrade-admin-shell/`。定向复用已提交Foundation导航/壳的外观和交互，禁止写AdminShell/globals/认证/registry/锁文件。导出ITradeAdminFrame、ShellMenuNode；props为menus、pathname、identityLabel、children、onLogout、logoutDisabled、logoutPending、footerNote、sectionTitle。menus仅可信服务端输入，不硬编码目录/权限、不发认证请求、不读取秘密或复制来源环境。使用CSS module/新前缀隔离旧全局样式；完整桌面/窄屏、分组折叠、面包屑、焦点/键盘语义。公共接线总控保留全部B3会话逻辑。
- 865-170 / B：仅新 `scripts/ai-itrade/core-management-resources/`。导出纯计划/校验器，及经现有withTestDatabase保护的显式apply入口；六类目标：admin-users、roles、clients、dictionaries、configuration、audit-logs。复用原实际policy定义/page availability，不新造权限语义；可创建必要directory(type=directory，permissionCode=null，后端输出path=null)与menu。已有记录身份/归属/状态不匹配时拒绝，不覆盖/复活/自动赋权，不执行DB写入。清单、事务/回滚/重复/碰撞测试与README放本目录。总控审SQL/权限/数据库及真实HTTP。
- 865-171 / C：仅 `apps/web/app/ai-itrade/_components/admin-overview/`；候补Worker。组件展示布局与数据授权分离，增加明确的完整空态布局选项，保留restricted数据裁剪。缺数据null/未接入，不能将restricted改project假装全局可见。不发网络、不造统计/角色/企业。只显示来自宿主的授权入口；宿主与API合同总控接收。
- 865-172 / D：总控只读核验，30分钟内明确渠道可用或阻塞。只读本项目源码与已授权test配置的键/状态，不输出值、不读来源秘密、不外发/付费调用。复用B3实际202/pending/零Token/401等证据；不重复制造认证成功。缺外部条件STOP并记录，112保持部分完成。

## 验证与接收

Node24、pnpm10.0.0、Next16.4.5；读应用AGENTS及本仓node_modules/next/dist/docs相关文档。每Worker自己的node_modules；可独立frozen install，不更改锁文件/不共享或复制凭据。只做定向目标测试、strict/适用类型和lint，不重型build或运行跨库AF旧测试。

候选交SHA、精确diff、来源文件+SHA、命令/结果/未测及明确STOP。候选目标通过可本地按正式标题提交，不表示总控CODE_VERIFIED/Linear Done；正式新门禁由总控独占登记和执行：A IT-002-A，B IT-002-B，C IT-038-A，D IT-006-C。Worker不得修改全局registry/正式RUN队列，不为未知门禁另跑无关AF卡。总控收到STOP后串行接收。

只允许本项目127.0.0.1:55440/ai_itrade_test，TEST_DATABASE_URL；每次写前重验实际用户/容器/卷，主dev独占。最多6实现片段/8–10有效小时含总控，本波3实现+1只读；03:00不新开、03:15冻结、03:40收口、03:55收齐STOP。112→113→115/126–129等真实依赖不删。无push/部署，出口OWNER_CHECK_PENDING。
