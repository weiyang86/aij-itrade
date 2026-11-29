# IT-B11-M2 审核发布与线索原权限串行装配

总控唯一Writer，Linear865-219/task_181887810355，起始8c81cf643ed33739a21aee02ac80a7aa44cabbf3。接收B73247b5、Cc3becfa、V9ba7731明确STOP及Orca released候选。B/C/V目录分别提交，公共装配本卡串行提交；没有修改原Foundation或扩大原父卡依赖/权限。

## 实际行为与共享影响

- 原BusinessAccess固定publication/lead事件；campaignId/leadId在同一事务解析到原marketing-task父记录，不另造线索权限或分派。普通用户继续原本人/明确分派SQL范围，列表、详情、跟进和导出分别校验。
- 匿名PublicCampaignAccess只从服务器已保存发布/批准/来源取得项目、企业和主体；原部署/插件生命周期、当前MemberUser、有效原Workspace成员和RBAC、邮箱业务前置、原父记录归属均重新核验。审核者必须具备当前企业显式review及operate，发布者具备operate。公开合同不要求保持发布时会话永远在线；账户停用/成员失效/撤review均真实公开404。
- 公开发布模板仅heading/body/ctaText/synthetic/publicationId/publishedAt，React纯文本安全显示；撤回、失效活动版本和无效链接不能继续留资。发布批准绑定不可变版本及SHA256摘要，旧slug不恢复。
- 原ClientAuthService新增窄业务入口，复用持久HMAC rate buckets、原15分钟窗口；新增隔离scope：每IP60、每IP+slug20。登录桶和原保护不变，不清限流、不保存明文IP。真实第21次请求429，最后一条HTTP后停止，不循环撞限。
- 原AuditLog保存事务内发布/线索/跟进和CID，公开失败由同owner脱敏记录；不记录联系人、邮箱、留言、请求body、密钥或Token。真实同CID故障回滚publication/lead/change和成功审计。
- 迁移53/54为审查过的增量publication/lead/change、精确绑定FK、一次撤回和append-only变更trigger；原目标保护核55440/database=user=sessionUser ai_itrade_test及容器/卷后deploy，重复deploy均54迁移PASS。没有reset、复制其他库或恢复原停用记录。
- 原campaign宿主追加发布/线索组件，复用原SDK、会话和SideEffectFence；授权CSV通过相同一次性fence才Blob下载。公开页面 `/ai-itrade/public/campaigns/:slug` 由当前真实发布接口驱动，不静态登记成授权后台菜单。

## 验证与失败保留

正式IT-008-B/run-Aw2eih完整门禁PASS；注册修正后最终run-ftPzGE PASS。包含163 API/Gate/公开当前主体目标、25组件目标、完整API/Web类型、Prisma编译验证、精确lint和真实证据重读。B正式IT-020-F/run-7QuYKW PASS；C正式IT-020-G/run-zrCnNz及V正式IT-004-I/run-ahoMWS PASS。B本地2ae3fec107b2be4dc2c672bf9c6468c42d281839、C8c0c73eaf63fdaa55a4c6341c7e70a4d918b9040、V4b9bf647baad0ca41798caefca8214aa5483b280逐卡精确提交；共享SHA在本卡提交后回读。目标替身不冒充真实HTTP或供应商。

注册失败保留：首个B正式门禁把files误填目录，runner正确拒绝Missing or invalid registered file，改为实际文件后重跑通过。初用IT-004-H与B10旧工具ID碰撞，实际命中了旧工具，不将该PASS当V证据；改用唯一IT-004-I并重跑V，聚合注册新增B11与旧批次ID冲突即拒绝，未覆盖或改写旧门禁。

真实主链89HTTP/18组PASS，补充38HTTP/6组PASS：准确独立审核后发布、同键重放/变input409、公开白名单、非法输入400、并发规范化邮箱去重、首payload不被覆盖、跟进CAS/409、原本人/分派及撤分派拒绝、原授权CSV转义/公式注入、撤回及活动新版本使旧公开GET/留资404。原review grant临时精确撤销→公开GET/留资404，原成员临时suspended→公开404/内部403，原Admin账号停用→公开404/内部401，恢复本次原先active账号不恢复旧会话。所有临时分派、故障对象、grant/membership精确恢复；实际PG复核无残留fault。模型Run/预留24→24，新增模型请求0。

原生UI实际选已批准版本并Enter发布；公开表单真实填入合成联系人/邮箱并同意，Tab抵达提交按钮、Enter收到成功；内部刷新列表→选实际新线索→保存已联系及备注→真实CSV下载。实际退出，原邮箱密码重新登录后发布详情及线索v2/备注重读。1440x1000及390x844目视截图，长ID/邮箱/原文可读。公开全页窄屏截图为Orca原生2x（780x2276，实际CSS390，未改图）；普通截图窄390x844，桌面原生省略15px滚动条为1425x1000，全部保留原像素。

原生发现并修复React开发effect replay使publication pending不清、卡住加载；新增目标证明dispose/start可重启，旧响应不能回填。另修正CSV宿主不要重复追加服务端已有BOM。丢弃实际1108x1338的误尺寸截图，重新指定视口、核DOM1440/390再捕获，不将错尺寸冒充通过。一次错误等待“退出自动跳转login”超时25秒，实际产品显示退出清空页，随后点击真实登录链接重登；不当作产品回归或修改预期。

忽略证据：B11-publication-acceptance.json、B11-publication-denials.json、B11-publication-native.json及b11-screens/publication-*/leads-*/public-form-*。工具没有重复付费模型测试。源marketing-task/result修订失效本轮NOT_RUN，保护已有真实源和批准引用；仅本次新campaign改revision2做真实失效，原来源绑定目标另标替身。原生CSV实际下载动作和HTTP导出CSV字节分别验证，未检查浏览器下载文件字节。

## 地址、边界及后续

工作台 `http://127.0.0.1:4775/ai-itrade/campaigns`；保留有效公开合成样例 `http://127.0.0.1:4775/ai-itrade/public/campaigns/Y6_rdv3-qJmoU6DbAG-XTADXDlAXULJK`，对应publication0231cd92-1be8-4ebb-8701-e095779b230e。示例英文revoked是历史测试用例名称，当前原grant/成员/账号已精确恢复且源有效，不表示该公开记录已撤回。

这是本机营销专用ClientMember审核/发布/留资独立切片，不是公网发布、真实人员独立审批、通用工作流、Admin统一审核或141/142/143/138父卡完整Done。所有父blockedBy保持。B11仍在运行、OWNER_CHECK_PENDING不反填；最终服务必须从干净已提交HEAD重启并重新截图，当前工作树截图不冒充最终SHA。
