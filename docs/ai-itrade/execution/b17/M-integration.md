# IT-B17-M 贸易PDF与Admin活动线索集成验收

Run `run_ea85fb033593`，Task `task_e789b4511266`，Linear865-259；root唯一dev与共享owner Writer。B16 `task_40bebe06c411` 的CODE_VERIFIED作为代码前置，负责人OWNER_CHECK_PENDING未反填。开工2026-12-01 06:28:15，硬截止12:28:15 CST。两席滚动A/C→STOP释放→B/D，另E必要SQL修复及一次只读复核；共7/8实现片，未启动条件扩展，没有自动续批。

## 实际交付

1. `/ai-itrade/trade-pdf`：原FileAsset上传→已有PDFJS真实提取→原贸易writer保存准确源版本→实际PDF页码/UTF-16范围→原识别运行与不可变建议→人工更正版本2→原JSON v2报告及受控原文件下载。原识别/报告页通过原recordId、enterpriseId跳转；来源页只读原识别list/detail，匹配准确源版本并用实际提取范围显示字段页码，读取前后均重验原PDF来源，不新增推理。只查询最近20条匹配候选，没有时明确提示进入原历史；不伪造识别或页码。
2. `/admin/plugins/ai-itrade/records/campaigns`、`/records/leads`：原Foundation AdminShell/useAdmin、真实SysUser、两个独立功能权限及原显式企业grant，原活动/结果/审核/发布/线索/跟进的只读投影。联系人固定脱敏，备注和原IP等不返回。批准、历史发布及原owner当前有效性分别展示；原审计按准确对象关联。同范围SQL/分页数量复算通过。没有可信Admin导出合同，导出保持禁用；未增写入、审核或导出权。

非业务Admin未重写、未修改Foundation；原文件/正文/知识/身份/授权/模型/预算/审计owner仍唯一。新增菜单只给指定合成nativeTarget新最小功能角色，原既有A只读grant未改；不自动授予所有管理员或普通角色，不恢复历史撤权。后端返回菜单，前端不静态制造授权。客户端PDF入口由原真实context返回，受私有test rollout开关控制；显示隐藏继承trade-documents配置，显示不产生API权限。

## 接收与提交

| 卡 | Task / 成功Dispatch | 候选与root接收 | 正式门禁 |
| --- | --- | --- | --- |
| A865-254 | task_60e9674d9eaa / ctx_52b383893c72 | 候选5b2f52e，root89b150a | IT-022-F/run-pIuXWO PASS |
| C865-256 | task_9f9f876f9b3c / ctx_9e3e79c9a814 | 未提交精确patch，rootd4089b9；不虚构候选SHA | IT-039-B/run-1evPaU PASS |
| M1 865-258 | task_fe2d4c834445 / root | 9c761e6992551b042e3a72a1b5fae4c97b97c78f | IT-022-G/run-w5dD6H PASS，原owner210检查/完整API类型/实际config-only启动 |
| B865-255 | task_aa47f45d6778 / ctx_a8b6cb971175 | 候选adecefd，roota2cbb79 | IT-022-H/run-6ckpOR PASS |
| D865-257 | task_43e3447da025 / ctx_f20881dad1ea | 未提交精确patch，root84d29a2 | IT-039-C/run-OhlGYY PASS |
| E865-260 | task_6accecc0488d / ctx_22cfcb50c1e1 | 未提交SQL patch，root8e8a478 | IT-022-I/run-7NjuUZ PASS |
| M865-259 | task_e789b4511266 / root | 本文同名正式提交；最终SHA见B17-final.json | IT-004-S/run-2uc0rr PASS |

所有Worker明确STOP并确认exited/released；旧未知任务未接管。首次默认模型不支持的两个启动失败保留，未写代码；按回执同Task/worktree接续已验证模型。候选测试double、原生组件预览、真实DB/HTTP、真实供应商和最终原生页面分层记录，互不冒充。

## 真实验证与修复

- `B17-pdf-http.json`：50次真实HTTP，三类实际文件、两页合同、准确原贸易源版本、原FileAsset配置键与业务UUID可信映射、重复key重放、改输入409、匿名401、跨企业403、跨用户403/404、缺失404、损坏/加密/无字/超页/超6000双限400；原审计注入503，原贸易三表及PDF元数据同事务回滚；未创建知识正文。
- `B17-pdf-recognition-http.json`：39次真实HTTP，三类新PDF来源各一次真实供应商请求、真实Run/Trace、字段quote与实际页码、人工更正新版本2、重复更正409、原JSON v2保存/下载、原文件字节一致、准确源版本1仍不变、刷新/重新登录历史重读。
- `B17-admin-http.json`：30次真实HTTP，原campaign创建/不同有权ClientMember批准/本地发布/合成访客留资/跟进作为数据前置；原SysUser独立目录与显式A grant、活动/线索分页、数量复算、准确原版本、固定脱敏、401/403/404、分别撤功能权限后独立拒绝、撤回后public404和Admin currentValidity无效、原CID审计。
- `B17-security-http.json`：12次真实HTTP，受控合成状态变化后逐请求检查失效成员403、账号401、仅view不能create403、Admin企业grant失效404、Admin审计失败503无正文、PDF首次读取后文件失效，第二次资格检查403且不泄露提取正文。临时状态按精确初值/CAS恢复，临时触发器移除；唯一新故障文件原owner删除。此为受控状态回归，原B16真实grant写入/撤销证据单列复用，不称生产人员独立验收。
- `B17-project-scope-check.json`：24项rollback-only SQL拒绝与不可变约束，无持久修改。迁移63已执行后发现配置键/UUID误比较；E追加64迁移，保留63原checksum和FileAsset数据，目标保护部署及重复部署均64项PASS。
- C初始动态kind目录在真实HTTP被原GLOBAL AdminAuthorizationGuard提前403，局部guard单测未覆盖该层。root改为两个静态权限目录 `/campaign-enterprises`、`/lead-enterprises`，不豁免原global守卫、不借AuthenticatedAdmin绕业务授权；前端SDK同步，新增原GLOBAL guard回归及真实分别撤权。旧动态URL不再作为成功合同。
- 测试工具首次用同时有两家企业的管理员测试跨企业，200为正确授权；改用原仅A运营验证B403。工具中grant状态误用revoked被原CHECK拒绝，原状态是suspended；改为原合法状态后实测当前grant拒绝。晚文件失效按原BusinessFiles资格拒绝403，原文件丢失字节才是404；据源码纠正分类，未降低保护。早期失败证据保留，不计PASS。
- `B17-native-core.json`：实际页面上传/提取/确认、原文页2、已有真实Run字段与PDF页码、原识别人工更正/报告历史、Admin真实masked线索及重登、Escape等待动画后焦点返回原记录按钮、Enter重开。1440/390实际开页和目视PNG；过渡动画、过期登录页截图不作为合格截图。最终同HEAD截图由seal另核验。
- 正式M门禁包含原GLOBAL权限16项、真实producer/SDK与PDF页码引用、原台账deep-link范围/迟到响应、门户隐藏与原贸易组件检查，完整API源/测试类型、完整Web类型、实际config-only宿主启动和定向lint。未变B16及此前认证/营销/贸易/共享/报告保护复用原有效证据，未无差别重跑付费或重型构建。

## 模型与边界

原owner实读从39/44到42/44，本批3次实际供应商attempt、无自动重试，新增内部计提0.006912元；累计used+reserved0.119120元，保留未结预留0.028384元与unknown历史。原44请求/1元硬限未提高，供应商实际金额UNREPORTED，不称账单费用。3份合成PDF，无真实客户内容，无新增渠道或依赖/锁变化。

文字PDF上限取原较低值：5MiB、20页、6000 UTF-16字符且6000 UTF-8字节，整份拒绝不截断；不是扫描OCR、合规或风险准确率验收。Admin只读台账不代表所有业务类型、联系信息明文或导出已实现。父145/147/143/156/120完整范围、blockedBy和负责人接收保持；新增独立范围通过后才Done，不自动关闭父卡。

## 复现、最终封口

Node24与仓库锁定pnpm；`node scripts/ai-itrade/test-database.mjs check`先核验唯一55440/ai_itrade_test容器、卷、身份，再以原migrate入口部署（无reset）。`node scripts/ai-itrade/test-smtp.mjs status|start|stop`管理本项目127.0.0.1:4777；`node scripts/ai-itrade/test-host.mjs start|stop`仅管理本项目4775/4776，stop后确认原manager退出再start；API就绪地址 `/api/ready`。测试库停止仅对已核验所有权的 `ai-itrade-test-postgres` 执行docker stop，保留卷和数据；不停止其他项目。

本批新工具 `b17-pdf-http` 会创建合成文件/记录，`b17-pdf-recognition-http` 使用先持久化幂等键且最多原三Run，不重新收费；复核优先读取已有B17-*.json而不是重跑全部工具。真实凭据仅本机忽略配置和合成账号文件，不写本文/Git/截图/Linear。

最终服务从本文同名干净提交启动；`node scripts/ai-itrade/b17-final-check.mjs --execute`只读核验运行SHA=HEAD、干净dev、DB保护、ready、真实路由、所有STOP释放、四张同HEAD截图与SHA256。最终SHA、逐卡提交、PNG尺寸/CSS视口、模型、Linear及进度以忽略产物 `B17-final.json`、`B17-screenshots-final.json` 为准，不用文档自引用提交hash。只有final PASS后才声明OWNER_CHECK_PENDING、保留服务；无push/部署/续批。
