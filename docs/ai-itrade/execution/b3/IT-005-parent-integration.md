# IT-005 / 865-111 企业归属与工作台范围验收

完整父卡集成Task `task_5158ce088805`，Run `run_ea85fb033593`。依赖：128真实接入 `task_116d36b95c77`、164页面 `task_9c8a437089a5`、163归属脚本 `task_f45173b0ae41`、165存储 `task_f34e57fb23e5`，及已通过110。不从候选Worker成功推断父卡通过；下表逐项核对父卡B-04/PLT-02企业归属与工作台子范围。其他AT-01账号、手机号、注册、完整业务操作/导出仍按112/113等后续卡，不在本卡完成范围。

| 父卡交付 | 实际实现与证据 |
| --- | --- |
| 一项目映射多企业 | ProjectProfile通过业务ITradeEnterprise显式映射A/B与两真实ClientWorkspace；项目、企业、Workspace ID/名称分开，不改名冒充 |
| 复用AIJ身份与成员 | ClientAuthGuard + MemberUser/ClientAuthSession；每次WorkspaceContextService读取真实membership/Role.code/read grant；home仅业务归属，不复制授权真值 |
| 受服务端校验的记录企业归属 | 六合成业务记录与两显式分派；同项目复合FK、owner到真实会员；124规则逐记录筛选，普通仅本人或明确分派 |
| 两企业独立访问 | 六账号分别home A/B，各三角色真实HTTP；A三角色及B独立普通用户真实页面；管理员只有显式B会员才跨企 |
| 跨企业/伪造与失效拒绝 | 47项HTTP：跨企/伪造/Workspace代企业403、匿名/坏或撤销会话401、成员/grant/企业/账号/分派变化下一请求重查；请求关联ID及业务service成功/拒绝审计 |
| 可复核样例归属脚本 | enterprise-fixtures plan/seed/apply；六合成来源URN；重复/并发幂等、错项目/改派/未知成员整批拒绝、不恢复撤权；保留原四账号身份/密码 |
| 可打开工作台 | /ai-itrade 使用真实目录/context；默认只用服务端home，选择后重新验证，切换/加载/拒绝/退出清空旧记录，迟到真实成功不覆盖新401 |

## 正式门禁和复用范围

- IT-005-A / run-QBHGAp：38迁移账本、9真实PG约束、schema/contracts/API类型。迁移重复执行通过，旧37项未改。
- IT-005-B / run-46Ol9P：55计划器/SQL边界、strict、11真实PG幂等与撤权保留。
- IT-005-C / run-HgRVoz：173规则、API类型、47真实HTTP/审计。
- IT-005-D / run-rXQjca：36组件+4传输边界、组件strict/Web类型、总控真实页面与四档布局；详见IT-005-S3-integration.md。
- `AIJ_VERIFY_WRITER=IT-005-E pnpm verify:task IT-005-E` / **run-ZahVkA PASS**：核对四份正式PASS证据、对应已提交实现文件保持不变；真实库复查两映射/六home/六归属/两分派，health/ready200、匿名401、三份截图文件及SHA。不是无差别重跑重型构建，也不把证据校验当新功能测试。

原DB探针全部限定55440/ai_itrade_test并重新核验容器/卷/连接身份。原生select弹出菜单的键盘选项在Orca内仍需人工复核；无应用监听的原生基准控件也复现，事件可信且未preventDefault，未改产品掩盖工具限制。功能选择/真实请求/受控更新、焦点/Enter退出已验证；原生弹出菜单人工项明确留OWNER_CHECK_PENDING，不写成通过。基础登录页既有useForm告警不影响本页读路径，保留待后续独立核验。

## 访问、提交与截图

Web `http://127.0.0.1:4775/ai-itrade`；Admin真实入口 `http://127.0.0.1:4775/admin/plugins/ai-itrade`；API `http://127.0.0.1:4776/api`。AIJ登录 `/client/login`、Admin `/login`。测试账号凭据只在本机Git忽略的test配置中。Admin真实项目概览仍为受限/业务数据未接入，不因客户端企业通过宣称127已通过。Admin原型预览 `/admin/plugins/ai-itrade/preview` 仍明确合成数据。

已串行集成：165 `5733fce`，163 `601e4c3`，128 API `9401a22`，164 UI **`1d3297c81b681a613c0181fdda07f068a5f78f4c`**。候选Writer全部STOP/released，总控原dev独占装配与DB检查。截图实际在1d3297c干净应用代码下获取并已逐张打开检查：

- `.artifacts/itrade-test/screenshots/client-workspace-b-1d3297c.png`：真实B普通用户，两条本人/分派记录。
- `.artifacts/itrade-test/screenshots/admin-project-real-1d3297c.png`：真实Admin上下文，业务数据未接入。
- `.artifacts/itrade-test/screenshots/admin-project-preview-1d3297c.png`：明确合成的原型概览。

浏览器逐项记录 `.artifacts/itrade-test/B3-enterprise-browser.json`；父卡收口 `.artifacts/itrade-test/B3-enterprise-closeout.json`。不保存Cookie、密码或完整登录响应。企业与记录均为纯合成测试数据；没有承诺经营模块或政府统计已上线。

本父卡企业归属/只读工作台范围CODE_VERIFIED，128完成不自动关闭111，而是在本记录完整核对后关闭。112现可进入其真实实现，113仍须等待112完整范围；112的手机号可信绑定及真实邮件/SMS渠道缺口尚未解除。所有Done仅工程范围完成，本批出口仍由负责人OWNER_CHECK_PENDING，不自动push/部署/扩批。

本项目服务复现：Node24 PATH下先 `node scripts/ai-itrade/test-database.mjs check`，再 `node scripts/ai-itrade/test-host.mjs start`；停止 `node scripts/ai-itrade/test-host.mjs stop`，工具验证PID/cwd/birth与专用端口，只处理本项目进程。数据库不reset、不复制真实库，保留服务供后续验收。
