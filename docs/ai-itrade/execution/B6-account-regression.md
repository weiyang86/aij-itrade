# B6 账号启停与新增业务归属回归

关联865-168原正式任务名：[IT-006/S2] 客户账号受控停用与会话失效。B6只调整验收脚本，账号/认证/会话/权限产品实现未改。

新增真实营销/文档记录后，旧脚本固定断言普通用户只有2条记录不再成立。现按当前项目/企业、active、owner或原Assignment从数据库独立求精确ID全集，与实际HTTP集合完全相等，同时坚持原两条B3样例恰好2条及所有access为own/assigned，未改成“至少2条”或放松范围。

修改后真实40项PASS。第一次正式复跑被原30次/15分钟登录IP桶挡住，disabled-new-login-denied返回429；预检提前结束的一次复跑仍在同窗口，均保留失败证据，没有清桶/禁用限流/改401预期。实际blockedUntil为2026-11-28T02:22:13.815Z。自然恢复后正式`AIJ_VERIFY_WRITER=IT-006-B pnpm verify:task IT-006-B`完整PASS，证据`.artifacts/verification/IT-006-B/run-GbtPsr/`，26事务helper、17实际React生命周期、完整API/Web类型及40真实HTTP/PG（锁竞争结果可覆盖可解释200或401，不改变拒绝要求）。最终记录`.artifacts/itrade-test/B3-account-status-http.json`、trace.jsonl均PASS。

启停仅合成账号，旧会话/tokenVersion的真实撤销保留；finally恢复原状态/验证metadata，临时读授权和负向无密码身份清除。112完整渠道仍未Done，原168产品范围没有新能力声明。差异仅本卡脚本与本记录，不含其他候选；不push/部署。后续避免无变更重复全量登录验收，以实际有效证据和当前改动选择必要检查。
