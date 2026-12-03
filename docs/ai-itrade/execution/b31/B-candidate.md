# IT-B31-B 真实贸易资讯与定时检索

来源21b598c；root唯一Writer，task_8fcddd671cb2，无Dispatch/子worktree。

复用原RuntimeRegistry/Job/Scheduler、ConfigurationService的ScopedConfig/CAS/ConfigurationChange/审计、SecretRef和原知识资料owner。新增公开资讯缓存及状态、资讯到资料的必要关联；后台插件设置保存启用、15–1440分钟周期、WTO/博查来源与检索主题。默认60分钟。客户端读取真实分页与来源时间，明确确认后保存标题/URL/摘要为本人资料，资料问答继续归原owner。原历史演示咨询保留在次要折叠区域，不改名冒充真实资讯。

WTO官方RSS真实HTTP200，解析器和原调度任务已接线；首次原服务采集返回406，保留真实failed状态及空列表，未写假数据。定位为Accept请求头内容协商后移除该自定义头；独立Node默认请求已证实200。**修复后的原服务采集尚未验收**：重建前Docker API先500、后socket消失，目标保护拒绝后未绕库执行。

博查适配仅固定官方web-search端点，密钥沿原`itrade.news.apiKey` secretRef配置；本批未配置/未调用博查，不声明付费平台通过。WTO公开摘要署名WTO news；不抓付费全文，不宣称实时法规或经营结论。来源说明：https://www.wto.org/english/res_e/webcas_e/rss_e.htm 、https://open.bochaai.com/ 。

正式IT-053-B最终PASS，`.artifacts/verification/IT-053-B/run-ZYSq3Y`；API/Web完整类型、定向lint通过。55440目标保护后schema重复执行通过。最后一行请求头修复后的新编译、真实采集、配置CAS、保存资讯及最终原生页面仍待M；代码候选不代表业务闭环验收。未恢复停用数据或增权。
