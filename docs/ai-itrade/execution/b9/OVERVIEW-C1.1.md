## C1.1 概览复算与记录撤权补充（C/D开工前冻结）
概览GET与detail GET均允许可选asOf（canonical UTC ISO，不能晚于服务器now，不能早于now-24小时，否则400）；不传由服务器取now。asOf=to/from=to-days*24h，D点指标/翻页必须传原overview.asOf，刷新/切窗清除旧asOf取新范围，不能因两个请求now不同造成计数差异。每请求仍以当前会话/角色/授权验证，asOf不是冻结权限。
C的只读统计在同一原gate短事务建立可信父记录cohort：先按原visible谓词选当前项目/企业/active/synthetic父记录并按id稳定FOR SHARE；普通用户还锁当前成员相应Assignment行FOR SHARE，确认所有非本人cohort父记录仍明确分派，否则安全拒绝/重读，不把赋权撤销后的旧cohort直接返回。聚合与明细只从该受控cohort计算，避免JOIN重复及回调期间分派撤权泄漏。保持与原owner锁顺序一致，原session/member/grant提交前照常重验；不能把cached asOf当旧权限。
D的api.details参数新增asOf?:string，overview参数也允许asOf?:string；其他合同不变。C需目标覆盖asOf窗口一致/非法时间、本人/分派及并发撤权，root再跑真实HTTP/PG复算与撤权锁等待。该补充不增加片段或原父范围。
