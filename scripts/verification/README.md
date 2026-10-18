# 任务校验入口（AF-002建立，AF-003至AF-006扩展）

在仓库根目录用 Node24 / pnpm10 执行：

```bash
node --test scripts/verification/runner.test.mjs
pnpm run verify:task -- AF-002
pnpm run verify:task -- AF-004
pnpm run verify:task -- AF-005
pnpm run verify:task -- AF-006
pnpm run verify:task -- AF-002 --prepare-manual
```

当前注册AF-002至AF-006。AF-003含构建和HTTP服务；AF-004用显式config-only验证81项配置断言，无DB连接。AF-005含94配置/执行器断言和11真实PostgreSQL用例，明确启动/重启两套本库服务并写合成哨兵，结束保持运行；不是只读/零写入校验。AF-006实际执行Prisma validate/generate、23项Schema/CLI断言、生成类型检查与API构建；只写忽略证据/客户端/构建缓存，无服务启动或DB连接，不是迁移验收。CLI接受一个AF编号、至多一个可选 `--` 及--prepare-manual；不接受自定义命令、注册表或跳过前置。未知AF-007实测exit2；先前AF-006/005/004未注册记录仍为历史。

## 注册表与审查

唯一注册 owner 为本目录 registry.mjs；runner.mjs 是唯一执行实现，reporter.mjs 接收 Node24 实际测试事件。没有后端 Controller/Service/DTO/Guard、数据库模型或应用装配变化。新任务由其唯一 Writer 定向注册，Trea 必须审查具体断言和命令语义；字符串声明、文件存在或 PASS 输出本身不能证明产品能力。

每项任务必须有非空 prerequisites 和 steps；每个条目必须提供唯一 id、command 参数数组、files 文件清单、非空 verification 明确验证项和 effects。files 只允许仓库内可读普通文件；缺失、越界或符号链接拒绝。重复 id、缺项、skip/optional 前置均拒绝，预检失败不会启动子命令。全部前置按注册顺序实际执行，任一失败立即停止，保留该子进程退出码，不执行后续步骤。

steps 的 kind：

- node-test：testFiles 指向真实 .test/.spec 的 mjs/cjs/js 文件，命令必须精确为 `[process.execPath, "--test", "--test-reporter=" + reporterPath, ...testFiles]`。使用结构化事件的总计及逐文件计数，要求每个文件至少一个通过用例、无失败/取消/skip/todo。零用例、只打印成功、缺文件、命令与文件不一致均非零；子进程本身还必须 exit0。
- check：真实命令及明确验证项，例如版本断言或实际质量门禁；进程退出码是执行结果。执行器不凭日志中的 PASS 判断。注册者对验证项与真实命令对应负责，人工审查不能省略。

effects显式列出writes、services、testDatabase、uniqueWriter；标签不是实际安全证明。AF-005的test-database-target已真实执行本地Docker context、双URL、凭据/资源归属和Compose白名单，后续每次写库/生命周期仍重复保护。其两服务和合成数据写入明确声明testDatabase=true，无源码探针。uniqueWriter=true仍需 `AIJ_VERIFY_WRITER=AF-NNN` 确认，不能用DB标签替代源码Writer交接。

子进程使用spawn(shell:false)参数数组，执行器自身不读.env；仅继承PATH/HOME/临时/系统/CI/语言/时区，不转发业务凭据、NODE_OPTIONS或父测试上下文。AF-005注册命令自行只读本库受保护的本机数据库文件，test不以dev URL兜底；Docker子进程只获明确本地context及当前自有密码参数，日志去敏，未读取旧环境。默认单命令60秒/4MiB，超时停止该次子进程组；Docker资源仍属持久本地服务，锁/状态需检查，不自动清库。Windows未验收。

注册表和钩子是受审查的仓库代码，并非任意代码沙箱；effects 不是系统权限隔离。Trea 应确认实际命令没有未声明的源码修改、服务或数据写入，不能只审查字段标签。

## 证据与结果

每次调用生成独立忽略目录 `.artifacts/verification/<AF-ID>/run-<随机值>/`，拒绝证据父目录符号链接。每条实际命令输出参数数组、前置/验证项、effects 和退出码，保存 `<id>.stdout.log`、`<id>.stderr.log` 及 report.json。保留原始 child exitCode/signal 和 effectiveExitCode；缺可执行文件为127，超时124，配置错误2，有效测试校验失败1，日志/报告保存失败非零。故意 child exit7 即使保存日志失败仍传回7，无 tee 管道掩盖。

报告按字段脱敏后再序列化。父环境中的敏感值、常见密码/Token/授权头/带凭据 URL/私钥格式，以及结构化敏感字段被过滤；不复制原环境内容到报告。证据是本机忽略文件，不自动提交或上传，也不宣称文件系统零写入。

## 显式人工准备

只有--prepare-manual调用注册prepareManual，要求safe=true、真实files/verification/effects、全部前置通过和完整普通steps；结果PREPARED，不执行普通steps或产生PASS。原函数型钩子仍限.artifacts/，不得声明服务/DB/源码写入。

AF-005按负责人本轮明确授权新增command型准备路径：scope必须owned-local-database，提供参数数组，无run函数混用；testDatabase=true、test-database-target前置、非空服务且全在正常steps声明中；写目录只准.artifacts/与.local-data/postgres/，禁止源码探针。实际命令经runEntry捕获退出码/日志，失败不PREPARED；缺范围/前置、额外服务、越界写入或混用run均有真实拒绝测试。注册代码是受Review的实现，不是通用命令沙箱；DB资源归属由AF-005工具再次实测保护。

AF-002 的钩子只生成 manual.json Review 指引，当前 Auth/Seed 未迁入，不能生成或宣称产品账号。合成账号夹具协议由 writeCredentials helper 支持并通过真实文件测试：密码仅写 Git check-ignore 确认忽略的本机 credentials.json，不回显；后续错误与日志也过滤该值。普通 note 的敏感字段被去敏，不能当作凭据交付文件。真实产品账号准备和数据库写入须由对应任务另行实现目标保护与安全钩子。

AF-003/AF-004仍无准备钩子；AF-005已由Codex执行准备，实际URL、DB角色、初始密码所在忽略文件、停止/保留卷清理命令在.artifacts/af-005/manual.json及任务准备报告，密码不输出、已有记录不重置。Trea不执行准备模式，人工步骤见 [AF-005记录](../../docs/execution/AF-005.md)。

文件创建请求 mode0600/目录0700，但实际权限受文件系统影响，本机 ExFAT 不作为 POSIX 权限支持证明。真实凭据仍由负责人安全配置，报告中不得存放。

AF-002初始48项自身测试保留；AF-005新增3项，目前51项。AF-006无准备钩子，无产品账号或新服务；人工只审查Schema/生成证据，见 [AF-006记录](../../docs/execution/AF-006.md)。AF-005本地实例/工具连接、AF-006部分Schema/客户端编译已实现，迁移/Auth/实际插件与正式底座仍未完成，不能互相替代验收。
