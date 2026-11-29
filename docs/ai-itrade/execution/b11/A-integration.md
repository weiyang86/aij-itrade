# IT-B11-A 企业营销版本独立审核闭环

Linear865-210，候选Task task_0f93d1dc5975/Dispatch ctx_2265447dc54f，注册worktree ITRADE-B11-CAMPAIGN-REVIEW，来源29f5c757。Writer明确STOP交0268ef71e3efab4e342d3f7e05b8f22c0570fb3e，Orca已确认released/closed_agent_terminal；root在b4e6c0b共享安全合同后精确no-commit接收，补原Controller/DI、原权限、schema/第52迁移、宿主及真实验收。

正式 **IT-020-E/run-SFfVJc PASS**：原Gate/14审核后端目标、15UI目标、完整API/Web类型、定向lint、真实HTTP/PG/原生页面证据。第一轮正式验证因证据工具错误地把原session probe允许状态数组与单值直接比较而失败；修正为保持原允许集合语义后复验通过，没有修改业务预期、权限或限流。

## 实际可操作范围

URL：http://127.0.0.1:4775/ai-itrade/campaigns ，当前授权企业内的“活动版本独立审核”。原草稿保持draft；从服务器准确保存版本提交申请，另一名同ClientMember身份空间且显式有review权限的企业身份批准/退回，保存不可变版本、决定和原审计，刷新/退出重登恢复。A仅审核闭环，不是活动公开发布/留资已完成。

审核者权限是原Workspace RBAC review AND operate，原Gate同tx前后重检；不推断admin角色即有审核权，不借用SysUser、不扩原父记录owner/assignment范围。原创建者和提交者均不可自审；每申请版本/来源/current准确绑定。B发布必须调用A内部requireApprovedSnapshot，同事务锁定与复核，不信任HTTP current标志。

## 真实证据

- 两个受保护工具共49次真实HTTP、42项业务检查：申请、独立批准、退回、幂等、冲突、真实修改使旧版本不可批、自审403、普通用户私有记录403、跨企业403/404、匿名401。
- 新review grant真实撤销403并精确恢复；成员真实暂停403/恢复；原账号API停用401、重新启用后旧会话仍401、新登录恢复200。没有恢复原来已停用的账号，只恢复本工具刚暂时修改的active合成对象。
- 指定唯一CID的临时AuditLog触发器仅拒绝该次success审计，实际HTTP503，批准和success审计均回滚，只留原失败审计；触发器与函数finally移除，数据库实读确认无残留。
- 两个不可变表实际PG UPDATE被55000拒绝并同连接ROLLBACK，原申请/决定不改写。第52迁移通过保护入口deploy及重复deploy，既有51迁移校验保留。
- 原资源登记只A中一个合成身份拥有review；knowledge仅明确列出的合成角色，第二次apply零变化；原AuditLog留登记证据。无普通角色自动review，无原grant覆盖/恢复。
- 原生浏览器真实Client会话，Tab聚焦保存按钮后Enter批准，数据库准确reviewId 2e7a3e9c-1ce5-446f-a433-5a3767b74575与审核者/意见一致。本人创建/提交的UI按钮明确禁用，服务端真实自审403另已覆盖。
- 1440x1000及390x844实际打开并目视复核；截图为原生PNG，桌面可能省略15px滚动条槽，不缩放。UUID/hash显示宽度约651/258px；窄屏无溢出且文字可读，不以单纯scrollWidth判断。

忽略证据：B11-review-http.json、B11-review-denials.json、B11-review-native.json及b11-screens/review-{1440,390}.png。源阶段为root集成工作区证据；本卡提交后代码SHA回读，批末必须从干净已提交HEAD重启和重采最终截图，不能把旧runtime.sourceSha当本卡。

## 必要UI修复和边界

实际宿主发现并修复HTML Unicode-v pattern的字面连字符、继承全局dl双列造成UUID窄列；只改组件局部样式，未改globals/AdminShell。增加同命名空间自审提示与表单禁止；404/权限拒绝后可显式重新走原列表授权，保留未发意见而不恢复旧私有记录。后者目标覆盖，原生主要成功/自审/键盘/两宽实测，未穷举每个普通角色的每种原生失败交互。

未新增模型请求；原Run/预留计数前后不变。原邮件/企业/文件/B10未变有效证据引用，不重复整套历史认证或重型构建。原SysUser Admin、权限变更审核/共享发布/短信/营销图像和正式父卡依赖均不关闭。不同合成身份流程不冒充独立人员验收。OWNER_CHECK_PENDING，无push/部署。
