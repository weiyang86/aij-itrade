# [IT-003] 冻结原型版本和需求验收映射：执行记录

## 1. 指派与工作区核验

- Issue：`865-108`；唯一 Writer：本 Orca Codex Worker。Run `run_ea85fb033593`，Task `task_4d57bdd68030`，Dispatch `ctx_8c36c3d08995`，Terminal `term_3267736f-04b2-4649-b2ef-cc09e6f64d0a`。
- 实际工作区：`/Users/lei/orca/workspaces/aij-itrade/ITRADE-IT003`；Orca worktree ID：`440b3301-71fb-42cf-a741-5b151f50a11b::/Users/lei/orca/workspaces/aij-itrade/ITRADE-IT003`；instance `8f6e4951-5956-4ab8-891c-75a8d7ba7b10`。
- `orca worktree show --json` 确认 repoId 为 `440b3301-71fb-42cf-a741-5b151f50a11b`，parent 为业务主仓 `/Volumes/Lexar/日常工作/2026/AI-iTrade/aij-itrade`，lineage 的 Run/Task 与派工一致；没有创建或切换分支。
- 起始 `git status --short --branch` 为 `## weiyang86/ITRADE-IT003`，无已有修改；HEAD 为负责人授权的本地 dev `4fbb1d4630f7d3fba88772ef407a99d43c718f1f`。`git rev-parse --git-common-dir` 指向业务主仓 `.git`；主仓当时为 `dev`，仅有未跟踪 `docs/ai-itrade/` 原件。
- remote 核验：`foundation` fetch 为 `https://github.com/weiyang86/aij-foundation.git`，push 为 `disabled://aij-foundation-read-only`，无 origin。Orca 残留的 Foundation project label 与 remote 不是业务仓 repoId；遵从本次负责人明确覆盖旧 AGENTS 主仓/origin 要求的授权，没有改 remote、Foundation、registry 或正式队列。
- 使用 Orca `orchestration` 与 `orca-cli` 的本机版本指南完成核验和交接；没有子代理、辅助 Worker、安装依赖、浏览器会话或应用/数据库进程。

## 2. 本卡差异与版本

[manifest](../baseline/manifest.json) 的 `AIIT-IT003-20261127-v1` 记录来源路径、原件字节/行数/SHA-256、工作区与派工、70 行追踪集、两端页面 key 和四张下游卡的建议隔离路径。[需求映射](../baseline/requirements-acceptance-map.md) 保留所有边界/功能/排除、交付/源码边界/验收程序/AT/政府指标，并给出原型行号、真实取证要求与未决项。

从主仓未跟踪目录逐字节复制以下四份材料，没有规范化换行或修改其内容；原始目录只读，原件保持未跟踪且未被暂存。冻结材料总计 1,376,263 字节。

| 原件 | 字节 / 行 | SHA-256 |
| --- | --- | --- |
| `AI-iTrade-Brain.html` | 718584 / 9337 | `df68b17bb2d54db6ec8eea1dede92c9d7cf4e24c287d208564dbe30d8393866f` |
| `AIJ-Foundation-AI-iTrade-Admin.html` | 644747 / 8517 | `00b50d998a8ec0bb96fa0d007c8385bfe02bf86ab37854bd6ddb7c62010c5974` |
| `appendix-1-scope.md` | 5434 / 48 | `ce74d80baebd685de43ab3ed017b2396dc774f99346e26ef66d925522773ed0d` |
| `appendix-2-acceptance.md` | 7498 / 61 | `84f87e5c9ed59a427c37e08234445cd500bec80ee68f4bbcf7926b5ec11aa459` |

本卡仅新增 manifest 允许的 7 个文件：四原件、manifest、需求映射、本执行记录。源码/锁文件/公共配置/registry/正式队列无差异，数据库/API/页面宿主/权限/运行日志无运行时变更；HTML 作为文档原型归档，不是导入实际宿主。访问地址：没有本卡启动或部署的系统地址。

## 3. 实际检查与结果

执行环境：Python 3.9.6，Node v24.21.0，Git 2.50.1。使用标准库与现有二进制，无包安装。以下文档专项检查通过后才创建候选提交；它们只证明冻结和追踪完整，不证明功能验收。

| 检查 | 实际结果 |
| --- | --- |
| 四原件来源比对 | 4/4 目标字节与主仓原件相等，SHA-256/字节/行数一致；来源未改写。 |
| manifest 与映射完整性 | JSON 可解析；4 原件及映射 hash 匹配；70 个追踪 ID 各有且仅有一行：效力 1、边界 8、功能 19、排除 5、交付 10、源码类别 3、程序 5、AT 10、政府指标 9；从原件独立提取集合逐组比对。 |
| 页面/组件输入 | 从原型提取客户端 11 页面/8 主菜单、后台 32 catalog/5 插件菜单/13 业务栏目，与 manifest/映射核对；865-122/123/124/125 四套输入/事件/隔离路径与完成边界齐全。 |
| 文档链接/源行 | 两个派生 Markdown 的本地链接可解析，C/A/S/T 明确行号不越界；功能行引用原附件行号并关联 AT 与交付证据。 |
| 原型脚本静态语法 | HTMLParser 提取客户端 1 个、后台 3 个 script；每个用 `node --check` 经 stdin 校验，全部 exit 0。没有执行脚本或模拟功能验收。 |
| 差异边界与格式 | 暂存集等于 manifest 的 7 项白名单。全量 `git diff --cached --check` exit 2，仅报后台原件 L767 的两个尾随空格；源文件同位置字节一致，按原件逐字节冻结要求保留，不清理。仅对新增 manifest/映射/执行记录执行 `--check -- <三文件路径>`，exit 0；原件用 hash 与源字节等值作为完整性门禁。 |
| Git 对象库提示 | `git add` exit 0，但 stderr 报已有 `objects/pack/._pack-6b1c3a85a3c6a96560cad36e729699b54b70f8c3.idx` 的 `non-monotonic index`（AppleDouble 命名文件）。本卡不改共享 `.git` 或清理元数据；暂存内容逐项回读并核对 hash，候选提交能否成功以实际 Git 回读为准，提示随交接告知总控。 |
| 继承的注册门禁 | 实际执行 `node scripts/verification/runner.mjs IT-003`，exit 2：`Usage: verify:task [--] AF-NNN [--prepare-manual]`。runner 参数仅接受 AF 编号，未注册 IT-003；此项明确为“不适用/未通过”，没有改 registry、伪造 AF 卡或写验收通过。当前派工明确要求文档/hash/映射检查通过后本地候选提交，按此执行。 |
| 功能/集成/性能/UAT/部署 | 均 `NOT_RUN`；本卡未运行 lint/build/服务端测试、数据库、模型调用、三平台真实联调、政府指标测试或部署。静态语法通过不填补这些缺口。 |

### 3.1 可重放的文档专项检查

在仓库根目录运行。脚本只读本地文件和 Git 元数据，不连接网络/数据库、不写产物；嵌入脚本经 stdin 送入 Node 进行语法分析。原件来源比对是冻结当时的单独实测，未来主仓原件可能有新版本，重放以本版本已冻结 hash 为准。

```sh
python3 -c 'from pathlib import Path; p=Path("docs/ai-itrade/execution/IT-003-freeze.md"); code=p.read_text().split("```python\n",1)[1].split("\n```",1)[0]; exec(compile(code,str(p),"exec"))'
git diff --cached --check -- docs/ai-itrade/baseline/manifest.json docs/ai-itrade/baseline/requirements-acceptance-map.md docs/ai-itrade/execution/IT-003-freeze.md
git diff --cached --name-only
```

```python
from pathlib import Path
from collections import Counter
from html.parser import HTMLParser
import hashlib, json, re, subprocess

root = Path.cwd()
m = json.loads((root / "docs/ai-itrade/baseline/manifest.json").read_text())
base = root / "docs/ai-itrade/baseline"
mapping = (root / m["coverage"]["mapPath"]).read_text()
execution = root / "docs/ai-itrade/execution/IT-003-freeze.md"
assert m["workspace"]["repoId"] == "440b3301-71fb-42cf-a741-5b151f50a11b"
subprocess.run(["git", "merge-base", "--is-ancestor", m["authority"]["baseSha"], "HEAD"], check=True)
allowed = set(m["allowedCandidatePaths"])
assert len(allowed) == 7
assert {str(p.relative_to(root)) for p in (root / "docs/ai-itrade").rglob("*") if p.is_file()} == allowed
for item in m["artifacts"] + m["derivedArtifacts"]:
    path = root / item["path"]
    assert path.is_file() and not path.is_symlink(), path
    data = path.read_bytes()
    if "sha256" in item:
        assert hashlib.sha256(data).hexdigest() == item["sha256"], path
    if "bytes" in item:
        assert len(data) == item["bytes"] and len(data.splitlines()) == item["lines"], path

s = (base / "appendix-1-scope.md").read_text()
t = (base / "appendix-2-acceptance.md").read_text()
c = (base / "AI-iTrade-Brain.html").read_text()
a = (base / "AIJ-Foundation-AI-iTrade-Admin.html").read_text()
ids = lambda text, pattern: re.findall(r"^\| (" + pattern + r") \|", text, re.M)
numbered = lambda prefix, n: [prefix + "-" + str(i).zfill(2) for i in range(1, n + 1)]
ex = re.findall(r"^(\d+)\. ", s.split("## 三、明确不包含", 1)[1], re.M)
proc = re.findall(r"^(\d+)\. ", t.split("## 三、技术验收程序", 1)[1].split("## 四、", 1)[0], re.M)
src = re.findall(r"^\| (交付源码|交付构建物|不交付源码) \|", t, re.M)
gov = [line for line in t.split("## 五、政府批复指标与责任/证据边界", 1)[1].splitlines() if line.startswith("| ")][2:]
assert ex == [str(i) for i in range(1, 6)] and proc == [str(i) for i in range(1, 6)]
assert len(src) == 3 and len(gov) == 9
expected = {
    "scopeRule": ["SCOPE-RULE"],
    "boundaries": ids(s, r"B-\d{2}"),
    "functionalRequirements": ids(s, r"(?:PLT|AI|KB|MKT|TRD|ANA|COM|DEP|DOC)-\d{2}"),
    "exclusions": numbered("EX", len(ex)),
    "deliverables": ids(t, r"D-\d{2}"),
    "sourceDeliveryClasses": numbered("SRC", len(src)),
    "acceptanceProcedure": numbered("PROC", len(proc)),
    "acceptanceCases": ids(t, r"AT-\d{2}"),
    "governmentIndicators": numbered("GOV", len(gov)),
}
assert expected == m["coverage"]["groups"]
all_ids = [value for values in expected.values() for value in values]
assert len(all_ids) == len(set(all_ids)) == m["coverage"]["totalTraceRows"] == 70
found = re.findall(r"^\| (SCOPE-RULE|(?:B|PLT|AI|KB|MKT|TRD|ANA|COM|DEP|DOC|EX|D|SRC|PROC|AT|GOV)-\d{2}) \|", mapping, re.M)
assert Counter(found) == Counter(all_ids)
for req in expected["functionalRequirements"]:
    row = next(line for line in mapping.splitlines() if line.startswith("| " + req + " |"))
    source_line = next(i for i, line in enumerate(s.splitlines(), 1) if line.startswith("| " + req + " |"))
    assert "S:L" + str(source_line) in row and re.search(r"AT-\d{2}", row) and re.search(r"D-\d{2}", row), req

client = m["prototypeInventory"]["client"]
admin = m["prototypeInventory"]["admin"]
page_block = c.split("const pages = {", 1)[1].split("};", 1)[0]
page_keys = re.findall(r"^  (\w+): \w+,?", page_block, re.M)
nav_block = c.split("const navItems = [", 1)[1].split("];", 1)[0]
nav_keys = re.findall(r"\['([^']+)'", nav_block)
assert page_keys == [page["key"] for page in client["pages"]] and len(page_keys) == 11
assert nav_keys == client["mainMenuKeys"] and len(nav_keys) == 8
catalog = a.split("const catalog = {", 1)[1].split("\n };", 1)[0]
catalog_rows = re.findall(r'^   (\w+):\{title:"([^"]+)",route:"([^"]+)"', catalog, re.M)
assert catalog_rows == [(p["key"], p["title"], p["path"]) for p in admin["navigationCatalog"]] and len(catalog_rows) == 32
section_block = a.split("  const sections = [", 1)[1].split("  ];", 1)[0]
sections = re.findall(r"\['([^']+)', '([^']+)'\]", section_block)
assert sections == [(p["key"], p["title"]) for p in admin["tradeSections"]] and len(sections) == 13
for key in page_keys:
    assert "| " + key + " |" in mapping
for key, title, path in catalog_rows:
    assert "| " + key + " | " + title + " | `" + path + "` |" in mapping
for key, title in sections:
    assert "| " + key + " | " + title + " |" in mapping
assert len(admin["pluginMenus"]) == 5
for plugin in admin["pluginMenus"]:
    assert plugin["path"] in mapping and "plugin." + plugin["id"] in mapping
for card in m["downstreamComponentInputs"]:
    assert card["issue"] in mapping and card["suggestedIsolationPath"].split("_components/", 1)[1] in mapping

for doc in [base / "requirements-acceptance-map.md", execution]:
    text = doc.read_text()
    # Check authored Markdown links; fenced replay code has no Markdown links.
    for target in re.findall(r"\[[^\]]+\]\(([^)]+)\)", text):
        if not target.startswith(("http://", "https://", "#")):
            assert (doc.parent / target.split("#", 1)[0]).exists(), (doc, target)
    for kind, number in re.findall(r"\b([CAST]):L(\d+)", text):
        assert 1 <= int(number) <= len({"C": c, "A": a, "S": s, "T": t}[kind].splitlines())

class Scripts(HTMLParser):
    def __init__(self):
        super().__init__()
        self.blocks, self.current = [], None
    def handle_starttag(self, tag, attrs):
        if tag == "script":
            self.current = []
    def handle_data(self, data):
        if self.current is not None:
            self.current.append(data)
    def handle_endtag(self, tag):
        if tag == "script" and self.current is not None:
            self.blocks.append("".join(self.current))
            self.current = None

script_counts = []
for html in [c, a]:
    parser = Scripts()
    parser.feed(html)
    script_counts.append(len(parser.blocks))
    for block in parser.blocks:
        result = subprocess.run(["node", "--check"], input=block, text=True, capture_output=True)
        assert result.returncode == 0, result.stderr
assert script_counts == [1, 3]
staged = set(subprocess.check_output(["git", "diff", "--cached", "--name-only"], text=True).splitlines())
assert not staged or staged == allowed
print(json.dumps({"result": "PASS", "baselineId": m["baselineId"], "artifactHashes": 4,
                  "traceRows": len(all_ids), "clientPages": len(page_keys), "adminCatalog": len(catalog_rows),
                  "pluginMenus": 5, "tradeSections": len(sections), "scriptBlocks": script_counts,
                  "allowedFiles": len(allowed), "functionalAcceptance": "NOT_RUN"}, ensure_ascii=False))
```

### 3.2 其他实际命令与复核方法

核验命令包括 `orca worktree show --json`、`orca repo list --json`、两工作区的 `git status --short --branch`、`git rev-parse HEAD --show-toplevel --git-common-dir`、`git remote -v`。复制比对以 Python `read_bytes()` 比较源/目标并用 `hashlib.sha256` 计算；四项相等且总字节数一致。读取源目录时没有暂存、移动或删除源材料。

候选提交前只对 manifest `allowedCandidatePaths` 明列的 7 文件执行 `git add -- <paths>`，再核对 `git diff --cached --stat` / `--name-only`、三份新增文档的 `--check` 和上面的专项检查。全量格式检查唯一原件尾空格与 Git 对象库提示如实保留在表中，不修改原件或共享元数据来消除提示；暂存原件经 `git show :<path>` 回读复算 hash。提交标题逐字为 `[IT-003] 冻结原型版本和需求验收映射`；提交后 `git show --format=fuller --stat HEAD`、`git diff-tree --no-commit-id --name-only -r HEAD` 与 `git status --short --branch` 回读。提交 SHA 通过 `git rev-parse HEAD` 取得并随 Orca worker_done 交回，避免在被哈希/提交的文件内自引用提交 SHA。本卡检查为同一 Writer 自查，不冒充独立复核。

## 4. 未完成项、人工查看与下游依赖

尚无功能验收证据：静态 localStorage/规则检索/模拟回调不能完成 AT；政府 20 企业/100 用户与 30 技术账号、90% 准确率、五语 95%+/效率、10000+ 流转/85% 利用率、PB/<1 秒/<100 毫秒、两种部署形式、三行业/三主题关系均已逐项保留责任与待确认条件。申报书/批复原件、P0 集、最终≤8 指标/5 问、测量公式/测试集、模型/三平台真实联调条件及 D-01～10 全套材料仍需后续负责方落实；不掩盖也不把这些缺口当成本卡冻结失败。

人工查看顺序：核对 manifest 的基线/四 hash → 打开原附件逐行对第 2～7 节追踪表 → 按第 8 节核对两端菜单/页面 key → 以第 9 节取得四张组件卡的 props/事件/隔离目录 → 按第 10 节保留未决项。可静态查看 HTML；本卡没有以浏览器实际点击/录屏作为通过证据。若总控另行启动原型本地服务，应标明“原型演示”，不能写成真实业务宿主上线。

下游 865-122/123/124/125 只可在其正式派工范围内消费基线；实际代码依赖必须引用总控接收本卡后的集成 Task 真实 ID/SHA。候选 Task 完成不等于集成 Task 完成、正式接收或对外发布。本卡不更新 Linear、正式队列/registry、不 push、不续卡。

## 5. Writer 交接

本卡文档专项检查通过后按授权创建一次本地候选提交，状态 `OWNER_CHECK_PENDING`；总控负责读取候选 SHA/diff、集成和适用正式门禁，负责人决定接收。

**Writer STOP：候选提交与回读完成后，本 Writer 停止本卡全部写入，不自行续卡；worker_done 回执确认即交回控制权。** 无其他 Writer 被授权在本次交接前并发改写这 7 个文件；后续修正需重新指派。
