# 数据库目标校验（AF-004）

这是连接前的本地配置保护。唯一解析/校验owner为scripts/runtime-environment.cjs；db-check.mjs只处理参数、环境加载、去敏输出和退出码，根package.json公开db:check。没有数据库driver、连接、SQL、Schema、迁移或Seed。

## 1. 明确选择环境

在本库根目录、Node24/pnpm10执行：

```bash
pnpm run db:check -- dev
pnpm run db:check -- test
```

模式必须显式为dev或test，至多忽略一个可选--，未知/缺失/多模式退出2。模式独立于APP_ENV：本库.env默认APP_ENV=development不会让显式test改读开发URL；NODE_ENV=test反而禁止显式dev。RUNTIME_PROFILE如有配置必须host，PROJECT_ID如有配置必须aij-foundation。生成项目应继续使用自己的AF-003项目契约和环境，不能套用本库固定白名单。

| 模式 | 唯一读取变量 | host白名单 | port | database及user（均精确） |
| --- | --- | --- | --- | --- |
| dev | DATABASE_URL | localhost或127.0.0.1 | 55432 | aij_foundation_dev |
| test | TEST_DATABASE_URL | localhost或127.0.0.1 | 55433 | aij_foundation_test |

每次只验证所选变量，不用另一个变量、POSTGRES_PASSWORD、模板值或默认URL兜底。未选变量格式错误不会妨碍当前模式；所选变量即使在DATABASE_ENABLED=false时仍须通过。APP_ENV/NODE_ENV不能替代显式CLI模式。宿主生产数据库、容器网络主机及生产监听策略由后续任务定义。

## 2. URL和凭据

- 协议仅postgres或postgresql，明确端口，user/database满足上表。拒绝原库15435、外部主机、0.0.0.0、开发/测试互换、库名后缀、其他用户。
- query仅允许省略或恰好schema=public；拒绝host/options/其他query、重复参数、fragment、空query、非法编码及URL空白/控制字符。不会做DNS解析或端口探测；localhost仍原样返回，不偷偷改写主机。
- 密码先URL解码，再复用AF-003密钥策略：32–4096字符、至少10种字符，拒绝常见replace/change-me/template/example/default/password/secret/local-only/test-only/qingqi模板及空白/控制字符。密码须独立生成，特殊字符URL编码；不在源码、命令行、报告或聊天中提供真实值。
- 命令只解析本库根可选.env，进程环境覆盖同名键，空字符串也覆盖；不执行shell，不读取原库.env。负责人只在本机忽略的.env安全配置真实凭据，保留已有配置，不上传或覆盖用户文件。检查 `git check-ignore .env`，不要打印其内容。

成功exit0，JSON为status=CONFIG_VALID、connectionAttempted=false及mode/variable/host/port/database/user；不含密码、完整URL或密钥指纹。拒绝exit2，只输出固定策略说明；Node URL解析错误及cause不会原样输出。通用本地环境读失败也只给固定错误。stdout用于成功，stderr用于拒绝。

## 3. 实测与人工验收

```bash
pnpm run verify:task -- AF-004
```

注册前置实际核对Node24、AF-003文件和Git忽略目标；三份注册测试文件共81用例，数据库文件含43用例，既有配置回归38。实际读取/读回忽略的随机合成.env，运行Node CLI和根pnpm两模式，核对成功/拒绝退出码、源文件摘要不变、不创建应用存储及原始/编码密码不出日志。网络拦截探针先用自检证明有效，再拦截任何CLI网络尝试；不监听或连接15435，不需要真实数据库。注册effects只允许.artifacts，无服务、testDatabase写入或唯一Writer源码探针；没有prepare-manual钩子。

负责人逐步人工检查：

1. 阅读脚本、注册命令和具体断言，运行上述verify命令，核对report.json、各命令exitCode和81个有效用例；每条实际CLI参数数组和退出码另存.artifacts/af-004/database-tests/run-*/的去敏.json。
2. 若要检查本机自己的配置，在Git忽略的根.env安全填写两个独立URL/密码，然后分别运行db:check dev和test；确认只显示正确host/port/database/user、CONFIG_VALID和connectionAttempted=false。不要把密码放进shell命令。
3. 留存原有环境配置；使用测试生成的独立合成.env副本分别留空TEST_DATABASE_URL、改为开发目标、15435、模板密码或外部主机。用 `node --env-file=<合成文件路径> scripts/db-check.mjs test` 检查均exit2，输出不含密码；不要修改真实环境或连接原库。
4. 记录Trea复核与负责人结果。本任务没有Web页面、管理员登录或数据库账号创建；Web3655/API3656本轮未保留运行，数据库端口仅为白名单配置，没有可人工登录的DB服务。

CONFIG_VALID只证明这份输入符合当前保护规则。后续connector/migrate/seed必须在同一进程对实际使用的环境再次校验，保持test与dev凭据独立；真实连接、readiness、空库迁移和写库证据须在其任务实际运行，不能用本项代替。
