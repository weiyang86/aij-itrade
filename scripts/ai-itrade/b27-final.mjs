// Root-only final seal after committed source, native screenshots and human PNG inspection.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import {readFileSync,writeFileSync} from 'node:fs';
import {createB9TestHttp} from './b9-test-http.mjs';
import {readSyntheticCredentials} from './test-seed.mjs';
import {browser} from './b22-browser-tools.mjs';
assert.deepEqual(process.argv.slice(2),['--final']);
const git=args=>execFileSync('git',args,{encoding:'utf8'}).trim(),read=name=>JSON.parse(readFileSync('.artifacts/itrade-test/B27-'+name+'.json'));
assert.equal(git(['status','--porcelain']),'');const sourceSha=git(['rev-parse','HEAD']),runtime=JSON.parse(readFileSync('.artifacts/itrade-test/runtime.json'));assert.equal(runtime.sourceSha,sourceSha);
const ready=await fetch('http://127.0.0.1:4776/api/ready').then(r=>r.json());assert.equal(ready.data.status,'ready');assert.equal(ready.data.reason,'READY');
for(const name of ['http','native','build','accounting'])assert.equal(read(name).status,'PASS');
const screens=read('screens');assert.equal(screens.status,'PASS');assert.equal(screens.sourceSha,sourceSha);assert.equal(screens.screenshots.length,8);
assert.ok(screens.screenshots.every(s=>s.visualReview==='PASS'&&s.sourceSha===sourceSha));assert.deepEqual(screens.consoleEntries,{client:[],admin:[]});
const build=read('build');assert.equal(createHash('sha256').update(JSON.stringify(build.changedApplicationInputs.map(p=>[p,createHash('sha256').update(readFileSync(p)).digest('hex')]))).digest('hex'),build.inputSha256);
const h=await createB9TestHttp();await h.login(0);const enterpriseId=h.fixture.enterprises[0].id,q='?enterpriseId='+enterpriseId;
const config=(await h.client(0,'b27_final_safe_config','/client/plugins/ai-itrade/communication-settings'+q,200)).data;
assert.equal(config.capabilities.externalSend,false);assert.equal(config.capabilities.modelReply,false);assert.equal(config.channels.length,3);assert.ok(config.channels.every(c=>c.displayEnabled&&c.connection==='not-connected'));
const http=read('http'),native=read('native');const detail=(await h.client(0,'b27_final_saved_followup','/client/plugins/ai-itrade/leads/'+http.leadId+q,200)).data;
assert.equal(detail.lead.note,native.savedNote);assert.ok(detail.changes.some(c=>c.revision===detail.lead.revision&&c.note===native.savedNote));
const audit=(await h.sql("SELECT c.id,c.version,ch.audit_log_id FROM scoped_config c JOIN configuration_change ch ON ch.config_id=c.id AND ch.config_version=c.version JOIN audit_log a ON a.id=ch.audit_log_id WHERE c.scope='project' AND c.scope_id=$1 AND c.plugin_code='ai-itrade' AND c.config_key='itrade.communication.settings' AND a.status='success' AND a.action='scoped_config_updated'",[h.projectId])).rows;assert.equal(audit.length,1);assert.equal(audit[0].version,config.version);
for(const [page,text] of [['8732d447-a655-4cf5-9b0f-3a6863128e73','跨境沟通'],['c5eb9461-de58-4433-8eef-503204da8b5a','渠道与回复设置']])assert.ok(browser(page).evaluate('document.querySelector("main").textContent').includes(text));
execFileSync(process.execPath,['scripts/ai-itrade/b27-accounting.mjs','--read-only'],{stdio:'pipe'});
const context='.artifacts/itrade-release/B27-'+sourceSha.slice(0,7);execFileSync(process.execPath,['ops/ai-itrade-release/prepare-context.mjs',context],{stdio:'pipe'});
const metadata=JSON.parse(readFileSync(context+'/BUILD-CONTEXT.json'));assert.equal(metadata.sourceSha,sourceSha);
const artifact='.artifacts/itrade-release/ai-itrade-B27-'+sourceSha.slice(0,7)+'-context.tar.gz',bytes=gzipSync(readFileSync(context+'/context.tar'));writeFileSync(artifact,bytes,{mode:0o600});
const accounts=readSyntheticCredentials();writeFileSync('.artifacts/itrade-test/B27-LOCAL-ACCESS.txt',[
 '仅本项目合成本地测试环境；不是外部平台账号或服务器生产凭据。',
 '客户端：http://127.0.0.1:4775/ai-itrade/communication',
 '邮箱：'+accounts.clients[0].email,'密码：'+accounts.clients[0].password,
 '后台：http://127.0.0.1:4775/admin/plugins/ai-itrade/communication-settings',
 '管理员：'+accounts.admins[0].username,'密码：'+accounts.admins[0].password,
 '平台收发、回调签名及回执尚未接入；回复模板非模型生成。',
].join('\n')+'\n',{mode:0o600});
assert.equal(git(['status','--porcelain']),'');assert.equal(git(['rev-parse','HEAD']),sourceSha);
const result={status:'PASS',ownerStatus:'OWNER_CHECK_PENDING',sourceSha,runtime,ready,at:new Date().toISOString(),configVersion:config.version,configurationAudit:audit[0].audit_log_id,leadId:detail.lead.id,leadRevision:detail.lead.revision,screens:screens.screenshots,consoleEntries:screens.consoleEntries,accounting:read('accounting'),package:{artifact,sourceSha,sha256:createHash('sha256').update(bytes).digest('hex'),bytes:bytes.length},privateLocalAccess:'.artifacts/itrade-test/B27-LOCAL-ACCESS.txt',newModelRequests:0,externalChannels:'NOT_CONNECTED',automaticTranslation:'NOT_CONNECTED',modelReply:'NOT_CONNECTED',remoteDeployment:'NOT_RUN',push:'NOT_RUN',credentialsLogged:false};
writeFileSync('.artifacts/itrade-test/B27-final.json',JSON.stringify(result,null,2),{mode:0o600});console.log(JSON.stringify({status:result.status,sourceSha,configVersion:result.configVersion,leadRevision:result.leadRevision,package:result.package,ownerStatus:result.ownerStatus}));
