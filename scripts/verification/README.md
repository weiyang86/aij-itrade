# 任务校验入口（AF-002建立，AF-003/AF-004扩展注册）

在仓库根目录用 Node24 / pnpm10 执行：

```bash
node --test scripts/verification/runner.test.mjs
pnpm run verify:task -- AF-002
pnpm run verify:task -- AF-004
pnpm run verify:task -- AF-002 --prepare-manual
```

当前注册AF-002/AF-003/AF-004。AF-003真实运行配置测试、两应用构建及声明的宿主/合成API HTTP测试，服务随后停止；它不是纯只读/零文件写入命令。AF-004执行43数据库目标/CLI测试与38配置回归，无服务、数据库连接或源码探针，只写.artifacts中的合成环境文件和去敏证据。CLI接受一个AF编号、至多一个可选 `--` 分隔符及可选 `--prepare-manual`；不接受自定义命令、注册表路径或跳过前置参数。无注册项退出2，AF-005已实测拒绝；AF-003时点AF-004未注册的旧记录仍保留。

## 注册表与审查

唯一注册 owner 为本目录 registry.mjs；runner.mjs 是唯一执行实现，reporter.mjs 接收 Node24 实际测试事件。没有后端 Controller/Service/DTO/Guard、数据库模型或应用装配变化。新任务由其唯一 Writer 定向注册，Trea 必须审查具体断言和命令语义；字符串声明、文件存在或 PASS 输出本身不能证明产品能力。

每项任务必须有非空 prerequisites 和 steps；每个条目必须提供唯一 id、command 参数数组、files 文件清单、非空 verification 明确验证项和 effects。files 只允许仓库内可读普通文件；缺失、越界或符号链接拒绝。重复 id、缺项、skip/optional 前置均拒绝，预检失败不会启动子命令。全部前置按注册顺序实际执行，任一失败立即停止，保留该子进程退出码，不执行后续步骤。

steps 的 kind：

- node-test：testFiles 指向真实 .test/.spec 的 mjs/cjs/js 文件，命令必须精确为 `[process.execPath, "--test", "--test-reporter=" + reporterPath, ...testFiles]`。使用结构化事件的总计及逐文件计数，要求每个文件至少一个通过用例、无失败/取消/skip/todo。零用例、只打印成功、缺文件、命令与文件不一致均非零；子进程本身还必须 exit0。
- check：真实命令及明确验证项，例如版本断言或实际质量门禁；进程退出码是执行结果。执行器不凭日志中的 PASS 判断。注册者对验证项与真实命令对应负责，人工审查不能省略。

effects 显式列出 writes、services、testDatabase、uniqueWriter。AF-002 只声明 .artifacts/ 写入，无服务、DB 或源码探针。服务清单只作审查/记录，不会自动启动任何服务。testDatabase=true 必须有实际 test-database-target 前置；该前置的真实 URL/目标保护需要后续数据库任务实现，标志不是数据库安全证明。uniqueWriter=true 必须有本轮唯一 Writer 的显式 `AIJ_VERIFY_WRITER=AF-NNN` 环境确认，负责人交接规则仍适用。

子进程使用 spawn(shell:false) 的参数数组；不读 .env。默认仅继承 PATH/HOME/临时目录/系统目录/CI/语言/时区，不转发业务凭据、NODE_OPTIONS 或父 Node 测试上下文。当前没有数据库/外部凭据的转发接口，后续能力须在对应任务审查扩展，不能拿 dev URL 或真实 Key 兜底。默认单命令60秒、输出4MiB上限；超时只停止该次创建的进程组（Windows 为直接 child），本轮未验收 Windows。

注册表和钩子是受审查的仓库代码，并非任意代码沙箱；effects 不是系统权限隔离。Trea 应确认实际命令没有未声明的源码修改、服务或数据写入，不能只审查字段标签。

## 证据与结果

每次调用生成独立忽略目录 `.artifacts/verification/<AF-ID>/run-<随机值>/`，拒绝证据父目录符号链接。每条实际命令输出参数数组、前置/验证项、effects 和退出码，保存 `<id>.stdout.log`、`<id>.stderr.log` 及 report.json。保留原始 child exitCode/signal 和 effectiveExitCode；缺可执行文件为127，超时124，配置错误2，有效测试校验失败1，日志/报告保存失败非零。故意 child exit7 即使保存日志失败仍传回7，无 tee 管道掩盖。

报告按字段脱敏后再序列化。父环境中的敏感值、常见密码/Token/授权头/带凭据 URL/私钥格式，以及结构化敏感字段被过滤；不复制原环境内容到报告。证据是本机忽略文件，不自动提交或上传，也不宣称文件系统零写入。

## 显式人工准备

只有 --prepare-manual 才调用任务的 prepareManual 钩子，要求 safe=true、注册 files/verification/effects。当前钩子只允许 .artifacts/ 准备，不启动服务、不写库或源码；前置仍必须实际通过，且所有普通校验注册项必须完整。结果为 PREPARED，不执行正常 steps、不生成 PASS；缺钩子、钩子失败或前置失败非零。

AF-002 的钩子只生成 manual.json Review 指引，当前 Auth/Seed 未迁入，不能生成或宣称产品账号。合成账号夹具协议由 writeCredentials helper 支持并通过真实文件测试：密码仅写 Git check-ignore 确认忽略的本机 credentials.json，不回显；后续错误与日志也过滤该值。普通 note 的敏感字段被去敏，不能当作凭据交付文件。真实产品账号准备和数据库写入须由对应任务另行实现目标保护与安全钩子。

AF-003/AF-004未注册人工准备钩子；显式请求仍失败，不借AF-002的PREPARED当作该项准备完成。AF-004只生成测试用随机凭据文件，不生成实际数据库或产品账号；人工步骤见 [AF-004记录](../../docs/execution/AF-004.md)。

文件创建请求 mode0600/目录0700，但实际权限受文件系统影响，本机 ExFAT 不作为 POSIX 权限支持证明。真实凭据仍由负责人安全配置，报告中不得存放。

48 项当前自身测试的断言见 runner.test.mjs；人工复核与本次实际证据见 [AF-002](../../docs/execution/AF-002.md)。本任务的测试通过不表示正式底座、数据库、Auth 或实际插件已完成。
