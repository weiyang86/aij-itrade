# IT-001 可复验证据命令

对应[核验报告](IT-001-baseline.md)。执行位置为ITRADE-IT001工作区，读取业务主仓与既有PID94677；只读，不启动或停止服务。2026-11-27 14:00–14:03的结果已收录报告，进程和文件后续变化应产生新记录，不能覆盖本次结果。

## A. 仓库、进程与版本

以下为实际执行命令；Git缺失ref/remote与IT编号不兼容的失败保留，不转记成功：

```sh
git status --short --branch
git rev-parse HEAD
git rev-parse dev
git rev-parse --show-toplevel --git-common-dir
git worktree list --porcelain
git remote -v
git remote get-url origin
git show-ref --verify refs/remotes/origin/dev
git config --get-regexp '^remote\.(origin|foundation)\.'
orca worktree current --json
ps -p 94677 -o pid=,ppid=,comm=,lstart=
lsof -a -p 94677 -d cwd,txt -Fn
node --version
pnpm --version
/opt/homebrew/Cellar/node@24/24.22.3_2/bin/node --version
node scripts/verification/runner.mjs IT-001
```

只显示目标端口的Orca扫描（Python代码用 `python3 -c` 执行）：

```python
import json, subprocess
d = json.loads(subprocess.check_output(['orca', 'ports', '--all', '--json']))
print(json.dumps({
    'scannedAt': d['result'].get('scannedAt'),
    'unavailableReason': d['result'].get('unavailableReason'),
    'ports': [p for p in d['result'].get('ports', []) if p['port'] in [4775, 4776]],
}, ensure_ascii=False, indent=2))
```

实际扫描scannedAt=`1795759142895`，unavailableReason=null；唯一目标记录为127.0.0.1:4776/PID94677、业务主仓repo440b3301、owner confidence=cwd，4775缺席。Node依次为24.21.0 / pnpm10.0.0 / 指定二进制24.22.3。runner输出Usage并exit2，未写验证产物。

## B. 安全配置读取方法

以下Node代码按本次实际检查方式精简为固定输出白名单。可使用指定Node二进制 `-e` 执行；不要直接打印ps eww或环境对象。仅调用配置解析函数，不实例化应用、数据库客户端或写存储；catch不输出含输入的异常文本。

```javascript
const fs = require('node:fs');
const cp = require('node:child_process');
const root = '/Volumes/Lexar/日常工作/2026/AI-iTrade/aij-itrade';
const raw = cp.execFileSync('ps', ['eww', '-p', '94677', '-o', 'command='], { encoding: 'utf8' });
const positions = [...raw.matchAll(/(?:^| )([A-Za-z_][A-Za-z0-9_]*)=/g)];
const env = {};
for (let i = 0; i < positions.length; i++) {
  env[positions[i][1]] = raw.slice(positions[i].index + positions[i][0].length,
    i + 1 < positions.length ? positions[i + 1].index : raw.length).trim();
}
try {
  const runtime = require(root + '/scripts/runtime-environment.cjs');
  const config = runtime.loadRuntimeEnvironment(env);
  const values = runtime.readApplicationEnvironment(env);
  const keys = ['profile', 'projectId', 'environment', 'namespace', 'serviceId',
    'webPort', 'apiPort', 'webUrl', 'apiUrl', 'issuer', 'cookiePrefix',
    'clientSessionCookie', 'storageRoot', 'enabledPlugins', 'capabilities', 'asyncRuntimeEnabled'];
  const output = Object.fromEntries(keys.map(key => [key, config[key]]));
  output.projectRoot = env.AIJ_PROJECT_ROOT;
  output.documentExportEnabled = config.documentExport.enabled;
  output.databaseTargetPresent = config.databaseTarget !== null;
  output.credentialsPresent = Object.fromEntries(['JWT_SECRET', 'CLIENT_JWT_SECRET',
    'CLIENT_AUTH_RATE_LIMIT_SECRET', 'CLIENT_AUTH_TOKEN_SECRET', 'AI_SECRET_ENCRYPTION_KEY',
    'DATABASE_URL', 'TEST_DATABASE_URL'].map(key => [key, Boolean(values[key])]));
  output.nodeModulesRealpath = fs.realpathSync(root + '/node_modules');
  console.log(JSON.stringify(output, null, 2));
} catch {
  console.log('CONFIG_LOAD_FAILED: no environment or exception input printed');
  process.exitCode = 2;
}
```

实际读取进程环境26个键，profile=project，projectId=ai-itrade，environment=development，AIJ_PROJECT_ROOT位于业务仓`.local-data/ai-itrade/development-4776`；auth/clientAuth/database/storage/async/export均false，enabledPlugins=[]，上述秘密和数据库URL均未配置。配置不是直接从Worker环境或主仓根.env猜测；以进程显式环境为优先，再按运行时loader加载对应project root。未复制或保存原始环境；未输出任何密钥、数据库凭据或哈希。

## C. 只读HTTP复验

实际使用Python urllib（HTTPError也读取状态及JSON），未携带Cookie或有效Token；代码按 `python3 -c` 执行：

```python
import urllib.request, urllib.error, json, datetime
print(datetime.datetime.now().astimezone().isoformat())
paths = ['/api/health', '/api/ready', '/health', '/api/auth/me',
         '/api/client/auth/me', '/api/admin/menus/my', '/api/admin/plugins',
         '/api/admin/logs', '/api/admin/files', '/api/client/files',
         '/api/client/ai/agents', '/api/client/ai/personal-workflows',
         '/api/client/workflow-executions/capability']
for path in paths:
    try:
        response = urllib.request.urlopen('http://127.0.0.1:4776' + path, timeout=4)
    except urllib.error.HTTPError as error:
        response = error
    except Exception as error:
        print(path, type(error).__name__)
        continue
    print(json.dumps({'path': path, 'status': response.code,
        'correlationId': response.headers.get('x-correlation-id'),
        'cacheControl': response.headers.get('cache-control'),
        'body': response.read(2200).decode()}, ensure_ascii=False))
try:
    response = urllib.request.urlopen('http://127.0.0.1:4775/', timeout=3)
    print('web', response.code)
except Exception as error:
    print('web', str(error))
```

结果：health200、ready503/DATABASE_NOT_CONFIGURED、其余API路由404、Web连接拒绝。另执行固定伪造Bearer的GET `/api/auth/me` / `/api/client/ai/personal-workflows`仍404，因此未验证认证guard拒绝。无业务POST；Python退出0只表示探针脚本完成，不等于服务验收通过。

## D. 基线与官方公告复验

四份基线用Python pathlib读取与hashlib.sha256计算，跳过文件名以`._`开头的AppleDouble旁文件；字节与哈希见主报告。HTML解析跳过script/style后仅见演示外壳，另对源码计数localStorage与fetch；未执行内联脚本。首次未跳过AppleDouble的读取发生UnicodeDecodeError，调整过滤后完成四份读取，未修改源材料。

安全公告通过浏览器搜索工具打开官方来源，并用以下维护方API只读获取结构化版本范围；不运行PoC：

```python
import urllib.request, json
for repo in ['vercel/next.js', 'pnpm/pnpm']:
    url = 'https://api.github.com/repos/' + repo + '/security-advisories?per_page=100'
    items = json.load(urllib.request.urlopen(url, timeout=20))
    print(repo, len(items))
    for item in items:
        if item['published_at'][:10] >= '2026-09-01' or repo == 'pnpm/pnpm':
            print(json.dumps({key: item[key] for key in [
                'ghsa_id', 'html_url', 'summary', 'severity',
                'published_at', 'updated_at', 'vulnerabilities']}, ensure_ascii=False))
```

本次返回79/34条，页长100已覆盖返回集；Next七项11月公告修复16.4.5，pnpm所引路径漏洞修复范围及Node24.22.3安全发布链接均见主报告。公告含有条件利用场景，版本命中不等于已复现漏洞。

## E. 本卡文档门禁

本卡未注册IT编号验证器；不改registry，不用其他AF编号代跑。适用门禁是精确文件范围、文档完整性、自查与候选提交；不标CODE_VERIFIED。实际执行UTF-8解码、末尾换行/无行尾空格、无冲突标记、无私钥/带密码URL/长Bearer形态、双文档互链与列出的源码接点存在检查，并用暂存差异白名单断言仅本卡两份文档；全部通过，`git diff --cached --check`退出0。

```sh
git diff --check
git add -- docs/ai-itrade/execution/IT-001-baseline.md docs/ai-itrade/execution/IT-001-baseline-evidence.md
git diff --cached --check
git diff --cached --stat
git diff --cached --name-only
git commit -m '[IT-001] 确认 AIJ 底座基线和可用宿主能力'
git log -1 --format='%H%n%s'
git status --short --branch
```

实际候选SHA通过worker_done交给总控，不自填到提交内容中。文档核验完成不抹去ready503、认证404、Web未运行或正式verify:task不支持的结果；AT-10继续部分核验 / 待后续运行验收，Writer在候选提交后STOP。
