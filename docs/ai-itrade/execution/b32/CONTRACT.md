# B32 操作阻断修复最小合同

2026-12-03 22:13 CST开工；base80193899a39d78fa80feff9cd85a61ec4ec7b9c5。本次客户五项问题，最多四片/12有效工程小时，目标优先完成实际操作，不push、不部署、不自动续批。原B31负责人待验不反填。Orca实际256终端已满，6条unverifiable不视为STOP；root唯一Writer，无新Dispatch或未注册worktree。

| 登记任务名称 | 允许范围 | 完整边界 |
|---|---|---|
| IT-B32-A 中文文件名与上传进度 | 原files owner命名规范化；原SDK/个人文件上传传输；iTrade upload宿主及目标测试 | 中文UTF-8 multipart正确入库/重读/下载名称；真实字节上传进度与确认阶段；失败/取消/身份变化不假成功 |
| IT-B32-B 贸易文档连续处理引导 | 原trade-workbench、documents-model、PDF入口/导入适配和目标测试 | 明显的保存继续/下一步；文字PDF通过原提取链获得可识别原文；非文字文件明确前置；原人工版本/CAS/归属不变 |
| IT-B32-C 营销方案运行恢复 | 原marketing-plan UI及原服务最小只读运行核对合同 | 已保存queued/running读取同Run并收敛真实结果；有界自动状态核对，unknown不重提新Run；失败/超时可解释且输入保留 |
| IT-B32-M 资讯分类列表与集成验收 | 原trade-news-feed独立目录、最小原查询分类扩展；总控公共接线、registry、记录、正式验收 | 分类准确过滤/同范围total分页、原文/保存/问答保留；原型列表布局；最终cleanHEAD/READY/1440和390 |

唯一数据库127.0.0.1:55440/ai_itrade_test，通过原withTestDatabase保护。只读排查实际客户上传文件的必要元数据，不复制正文进日志、测试数据或模型。新上传验证只用合成文件。旧不可变版本不改写；旧损坏文件名只能可逆恢复或明确提示，不猜测丢失字符。新问题和来源仍归原owner。

权限/身份/企业范围/原审计不放宽；原FileAsset字节及checksum不改，原模型Run/Trace/预算唯一。优先恢复用户已有请求，不新增付费探针、不改68累计请求和1元硬限、不清unknown或预留。必要新真实验证最多一条合成请求，先实读预算，超出原剩余额度不执行。

API沿原success/data/envelope；列表items/total/page/pageSize；ID、ISO日期、状态和下载Content-Type沿原DTO。新增分类必须在服务端完成过滤，不能只过滤当前页伪装全量。无用户资料正文离开本地；公开WTO/博查沿B31合同，博查未配置继续如实标注。

验收：中文/英文/组合字符及非法文件名、真实upload进度、刷新重读；贸易保存→明确下一步→识别就绪/真实历史；方案原Run状态及幂等/撤权；资讯分类/分页/空态/错误；目标测试+适用完整类型/lint+必要真实HTTP/原生页面。不重复未变重型套件或付费运行。最终逐张目视两宽PNG、干净提交及runtime.sourceSha一致后OWNER_CHECK_PENDING。
