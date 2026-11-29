# IT-B11-M3 企业资料原owner与来源问答串行装配

865-221 / task_edd8e6183a36，root唯一Writer，起始干净3f3cdab。D c81203f、D2 92fa231、E b46cd42、R4a4f4c9均明确STOP并Orca回读exited/released后精确接收。候选独立提交与本片SHA以Git回读及批末索引为准；CODE_VERIFIED不是负责人接收，父卡依赖保持。

## 实际功能与原owner

`/ai-itrade/enterprise-knowledge`：真实邮箱运营会话→当前授权企业→本人TXT/MD/CSV导入或粘贴→原文/编辑/停用→不可变原文历史→词项检索/精确UTF-16引用→原AiCenter真实来源问答→本人七天历史→刷新与真退出重登恢复。当前本人私有，不扩成企业共享，不声称向量、PDF/OCR、行业数据库或最新法规。三个主题是纯合成样例，回答明确资料不足和人工核实。

原AiKnowledgeService持有文档/问题；新增application metadata及原owner历史版本，不复制正文/文件/Job/Run/Trace/成本/身份/审计真值。原TXT/CSV导入校验抽成唯一knowledge-import helper。原generic文档/问题/引用/web-source/执行/evaluation排除app私有行，旧appnull共享合同保留。企业/Workspace可信映射、author、原知识权限、实时会话/账号与原BusinessAccess同tx重检。模型网络在事务外，结果提交再次授权及核对所有来源版本；GET不创建Run。

第55迁移`20261129220500_ai_itrade_knowledge_application`审查后在原目标保护入口部署及重复执行，DB/user/sessionUser均ai_itrade_test，容器/卷标签与55440绑定核验；无reset、真实库复制或旧授权覆盖。版本PK/FK/不可变保护及既有数据appnull兼容。

原AiCenter固定Agent `itrade-enterprise-knowledge-v1` / Prompt `itrade-enterprise-knowledge/v1`，私有snapshot `4d3b064698addaf12c74786db2f46bff88122daad9b4ed483732e2fa44da560f`，原catalog v5。仅root定向准备原allowlist，DB/JWT/Cookie/SMTP/存储和旧snapshot均逐项保持。CRUD与三次真实问答通过后才启用test宿主入口；菜单取服务端有效权限。旧通用CitationDetails仅加可选历史说明，默认行为保留。

## 正式与真实证据

- IT-008-C/run-TgB8f6 PASS：184原Gate/owner/API/runtime目标、11组件目标、完整API与Web类型、Schema、精确lint及真实证据回读。
- D IT-024-D/run-GWSgki、D2 IT-024-E/run-f5veu2、E IT-011-D/run-n9qYnz、R IT-004-J/run-7s9ULi均PASS，正式ID与旧批次无碰撞。
- `B11-knowledge-acceptance.json`：159真实HTTP/22组，导入三格式、CAS/409/原文v1-v4、三主题词项/位置/三次真实问答、原Question/Job/Run/Trace、匿名401、同企业跨作者/跨企业/伪造归属拒绝、generic旁路拒绝、CID与原审计。修改原文后全部旧问答/引用409，停用后404。
- `B11-knowledge-denials.json`：12真实HTTP/6组，原query/manage撤权403及成员暂停403、generic evaluation私有404；只把本次新建无依据refusal推进八天，GET410，再调用原AiKnowledgeService清理实现；预检仅这一条过期才允许，正文/答案/引用已清、有效问答保持。原小时调度器计时未等待，不声称已实际等待七天。精确恢复仅本次测试前active授权/成员，未恢复历史停用记录。
- `B11-knowledge-native.json`：原生Enter提交第四次真实问答、答案/精确引用/来源弹窗、Escape关闭、四个原文版本中v1实读、实际退出→邮箱密码重登→本人历史和答案恢复。1440/390实际打开目视；最终截图及运行SHA须以批末干净HEAD索引为准。

本片真实调用4次均succeeded；累计28/32，输入1308/输出562 tokens，新增内部保守计提0.007112 CNY；累计含预留0.097054，原unknown预留0.028384保留，供应商金额UNREPORTED。原累计32请求/1元不提高，无新增队列或账本。四个Run依次dd172212、aa4e0a5e、4268d96c、148b7481；精确Run/Trace在忽略证据中。原三主题资料失效后旧回答拒绝，第四次有效TXT来源供重登验收。证据重读不再收费。

## 实测发现及修复

历史列表原先因一条旧来源失效拒绝整个列表，现于count/pagination前排除失效来源，并逐条锁内再次核验；原单条/引用仍409/404。真实R和原生第四条证明旧失效记录不影响新有效历史。原生pending Run带合法证据，前端误拒响应，现接收证据但无答案仍不显示完成，补目标回归；真实生成未重复扣费。AntD Spin的div嵌p导致开发hydration告警，改为div状态容器。

工具初次PG timestamp不带时区被按CST解析、重复样例共词命中、generic AuthExceptionFilter封装误判及history旧预期分别修正；失败证据保留，不篡改产品检索/时区/错误状态。一次catalog publish在热重启未ready被拒，ready200后原幂等发布成功。一次补充拒绝工具误用question作者列名，预检42703无写入，按原member_id修正后PASS。

额外原Foundation历史套件并非本项目运行入口：AF-118/119因未提供其TEST_DATABASE_URL在连接和建库之前拒绝，未提供其他目标或重跑；旧离线knowledge-lifecycle-fence loader缺已有knowledge-citation白名单，未执行到业务断言，记NOT_RUN/旧工具待适配。原knowledge-citations离线18目标通过。上述不写成整个历史套件通过，批末通过55440原HTTP复验通用导入/范围及双端冒烟；不为旧工具创建其他库。无无差别重型构建。

## 状态和后继

本卡及D/D2/E/R仅对应独立范围正式通过后精确本地提交，随后完成实际集成Task和Linear回写。112/SMS、Admin三类审核、向量KB-01及131/132/135等完整父卡未关闭。当前12/12片段已满，只进入预留总控M最终回归与收口；不扩展P2，不push/部署/自动续批。
