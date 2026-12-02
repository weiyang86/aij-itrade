# AI-iTrade 客户试用交付

本目录准备由负责人在自有服务器执行的交付流程。没有自动部署、push、生产数据库写入或正式负责人接收。当前B28项目后台/登录品牌与原管理能力装配见`docs/ai-itrade/execution/BATCH-20261202-B28.md`及`b28/M-integration.md`；最终环境以忽略产物`B28-final.json`为准。B28同时更新API与Web，无新迁移或权限seed，新增页面仍要求原功能权限和显式企业范围；未登记权限或未装载插件不因菜单发现而可用。新Foundation组织/数据范围/会话等未迁入能力详见覆盖记录，不在本版构建中伪装已完成。

本版包含此前B27沟通模板/设置、经营工作台、分析决策和湖仓优化。三平台仍未接真实账号，保存设置不等于连接成功。B24湖仓两表迁移的升级要求仍按下文执行，构建成功不代表服务器上线。本地合成测试账号、私有配置、数据库和截图均不在部署上下文中。

## 1. 发布输入与目标

- Node 24、pnpm 10.0.0、锁定依赖；最终镜像内包含编译后的应用、原运行入口及必要依赖，不复制 `.env`、测试库、测试账号、上传文件、Git或原业务源码目录。
- `prepare-context.mjs` 只从干净已提交HEAD导出构建白名单，`BUILD-CONTEXT.json`记录源码SHA及输入摘要。该源码构建上下文仅给部署负责人使用，不应放在公网Web目录或发给试用客户。
- 在服务器原生架构构建；不得把本机Darwin依赖或ARM镜像当成AMD64构建。选择经过核验、按摘要固定的Node24 Debian镜像，原依赖和应用版本不变。
- 本模板使用Linux Docker host网络，应用仍只监听127.0.0.1:4775/4776，复用服务器本机已有PostgreSQL和HTTPS反向代理。不能原样用于Windows或Docker Desktop生产部署。
- `AIJ_PUBLIC_ORIGIN` 是唯一可信HTTPS浏览器来源；保留内网监听地址。代理保留真实Origin，覆盖转发头，恰好一层本机可信代理。不要把Origin重写为localhost。

## 2. 从最终HEAD准备并构建

在业务仓、干净最终HEAD执行：

```sh
node ops/ai-itrade-release/prepare-context.mjs .artifacts/itrade-release/context
```

输出目录内的`context.tar`才是唯一构建输入，`BUILD-CONTEXT.json`为清单。Git正规文件直接封装，不解包外置盘元数据；旁边可能存在的`._*`不得发送给Docker。将归档与清单以私有方式传给部署负责人。以下在Linux目标服务器、归档所在目录执行，先将示例变量替换为实际值：

```sh
export AIJ_SOURCE_SHA=最终40位提交SHA
export AIJ_NODE_IMAGE=已核验的Node24镜像名@sha256:实际镜像摘要
export AIJ_RELEASE_IMAGE=ai-itrade:实际提交SHA
docker build --file ops/ai-itrade-release/Dockerfile --build-arg NODE_IMAGE="$AIJ_NODE_IMAGE" --build-arg SOURCE_SHA="$AIJ_SOURCE_SHA" --tag "$AIJ_RELEASE_IMAGE" - < context.tar
docker image inspect "$AIJ_RELEASE_IMAGE" --format '{{.Os}}/{{.Architecture}} {{.Id}}'
```

构建不读取私有运行环境、不连接数据库或调用模型。构建阶段的`build.ai-itrade.invalid`只用于严格校验编译配置，浏览器API编译为`/api`。真实域名在运行时单独提供。`RELEASE.json`记录源SHA、Node、平台、构建ID、锁及入口摘要。

## 3. 升级与首次安装必须分别处理

**升级已有AI-iTrade环境**：先停止写入，核对原项目/生产命名空间、现有账号状态和角色、企业映射、原模型配置及数据库迁移状态。由服务器负责人备份原数据库和独立文件目录，记录旧镜像摘要。升级不能重置密码、覆盖授权、恢复停用成员或导入本机测试库。

**B24 新增迁移必须纳入升级审查**：`20261202140000_ai_itrade_lakehouse_governance` 增加本人合成治理演练的状态与不可变运行记录两张关联表，依赖原项目、企业、工作区及成员，未包含真实外部渠道数据或生产样例种子。没有应用该迁移时，湖仓治理检查、修复及记录查询不可用。由服务器负责人先核对目标和备份，再通过原 Prisma owner 应用经审查的缺失迁移；本地68项迁移通过不代表服务器迁移已经执行，也不代表生产数据可以从测试库复制。此前其他缺失迁移同样须逐项审查，不得假设只更新页面即可完成升级。

**首次空库安装**：本仓原`db:seed`及`scripts/ai-itrade/test-*`为本地开发/测试工具，不支持生产初始化，不得修改环境名或目标保护强行运行。空库需要经批准的生产初始化：原组织/项目、首个管理员、注册并验证的客户端身份、Workspace与业务企业可信映射、明确最小角色权限、插件资源与生命周期、原模型Provider/SecretRef/模型/Agent/Prompt/价格及预算。仅创建表或启动容器不足以得到可操作客户版本。若尚无该初始化交接，本材料只能作为构建及启动候选，必须先补齐初始化并实测登录、授权企业和新生成，不能宣布交付完成。

生产迁移由负责人核对目标、连接身份和备份后运行原Prisma迁移；本机不执行生产迁移。禁止reset、从测试库复制数据、迁移历史造假或用测试默认口令兜底。运行镜像保留原Prisma schema/migrations和CLI，供经过核验的运维过程使用。

## 4. 私有运行配置

在Linux服务器私有构建目录解开`context.tar`取得本目录运维模板（不向公网开放源码）。将`runtime.env.example`复制到服务器Web根目录之外的独立私有目录，权限600，目录700；通过安全方式填写，禁止整份source本机测试环境、提交Git或打印密钥。

- 生产数据库必须为loopback且用户/库名均属于`ai_itrade_production`命名空间，使用独立强密码及批准端口。
- 四个认证密钥必须分别生成；保留生产issuer/cookie与测试隔离。现有环境升级保留原有效密钥及账号生命周期，不能随意轮换导致全员失效。
- 存储挂载到`/opt/ai-itrade/.local-data/ai-itrade/production/storage`，独立目录由服务器负责人预先创建并授权容器UID1000使用；不得指向Foundation或测试上传目录。
- SMTP4777是本机合成邮箱验收服务，不是服务器生产邮件。生产通知owner/SMTP未配置时保持关闭，注册验证与密码找回不能声称已上线。不要将仅允许`example.test`的本地SMTP适配用于真实外发。
- 模型使用原Admin模型中心、原SecretRef、Agent/Prompt、预算及Trace，不复制测试Provider密钥或账本。完成原owner配置后才能开启`AI_CENTER_LIVE_ENABLED`。`AI_CENTER_CLIENT_EXECUTION_ENABLED=false`仍允许走经过业务授权的唯一执行入口。
- `AI_CENTER_MAX_REQUESTS=68`只是请求累计上限，不创建费用额度；实际目录预算与预留继续由原owner判断。负责人应在试用前读回生产实际槽数、预留、unknown和费用，再安排现场生成，不清历史或切换账本规避限额。

提供Compose用的三个非秘密选择器（运行私有值在env_file内，不放在命令行）：

```sh
export AIJ_RELEASE_IMAGE=ai-itrade:实际提交SHA
export AIJ_RUNTIME_ENV_FILE=/实际私有路径/runtime.env
export AIJ_STORAGE_DIRECTORY=/实际独立路径/storage
docker compose --file ops/ai-itrade-release/compose.yaml config --quiet
docker compose --file ops/ai-itrade-release/compose.yaml run --rm --no-deps api preflight
docker compose --file ops/ai-itrade-release/compose.yaml up --detach
docker compose --file ops/ai-itrade-release/compose.yaml ps
```

`CONFIGURATION_VALID`仅表示配置校验，不代表数据库READY或业务初始化通过。两个服务健康检查都通过后，将`nginx-location.conf.example`合入已准备好的HTTPS虚拟主机，先检查配置再由负责人重载。不要覆盖整份现有Nginx配置或停止其他项目。

## 5. 服务器交付门禁

按顺序实测并保存脱敏证据：

1. 原API `/api/ready`返回200且`data.reason=READY`；Web登录页可访问，`RELEASE.json.sourceSha`为最终提交。
2. HTTPS域名登录，Cookie安全属性正确；跨来源POST拒绝。浏览器请求为同源`/api`，没有开发机IP、混合内容或CORS错误。
3. 客户身份只能看到明确授权企业和记录；匿名、无权、跨企业及撤权拒绝。Admin与ClientMember身份继续独立。
4. 一条真实营销新生成，原Run/Trace、Token和预算可读；保存人工新版本、刷新/重登和授权JSON导出。模型等待/unknown显示真实状态，不重复生成消耗额度。
5. 文字PDF提取/页码、贸易已有识别/报告、知识检索/来源问答、审核发布边界各执行一条约定场景。未完成项列明，不能用本机截图冒充服务器验证。
6. 1440/390实际浏览并检查console；用户确认后才能把“可访问候选”升级为客户交付版本。

没有通过上述服务器门禁，仍为`SERVER_ACCEPTANCE_PENDING`。本机开发报告不代替生产或负责人验收。

## 6. 状态、停止与回滚

```sh
docker compose --file ops/ai-itrade-release/compose.yaml ps
docker compose --file ops/ai-itrade-release/compose.yaml logs --tail 100 api web
docker compose --file ops/ai-itrade-release/compose.yaml stop api web
```

日志仅本机安全读取，分享前脱敏。停止不删除数据库、挂载文件或模型历史。回滚先停止当前两个应用，将`AIJ_RELEASE_IMAGE`指回已核验旧摘要再启动；数据库和存储不自动降级、删除或覆盖。若迁移存在不向后兼容变更，按负责人事先审定的恢复方案处理，不能自动reset或直接覆盖数据库。
