import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';

const root='/Volumes/Lexar/日常工作/2026/aij底座/aij-foundation';
const read=path=>JSON.parse(readFileSync(path,'utf8'));
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const git=(...args)=>execFileSync('git',args,{encoding:'utf8',stdio:['ignore','pipe','pipe'],maxBuffer:96*1024*1024}).trim();
assert.equal(process.cwd(),root);assert.equal(git('branch','--show-current'),'dev');
assert.equal(resolve(git('rev-parse','--git-dir')),resolve(git('rev-parse','--git-common-dir')));
assert.equal(git('remote','get-url','origin'),'git@github.com:weiyang86/aij-foundation.git');
assert.equal(git('rev-parse','origin/dev'),'8ba3d30271db8862798665fd81480cc6f573e696');
const folder='docs/planning/auto-ai-program-20261105/W26/',source=read(folder+'AF-235-ROOT_SOURCES.json');
assert.equal(source.candidate,'8845186b60882ee72d5e7adf11640515b7ab5946');
assert.equal(source.originalStop,'msg_3ebe2e4bfcd1');
assert.equal(git('rev-parse',source.candidate+'^'),source.bootstrap);
assert.equal(git('show','-s','--format=%s',source.candidate),'提供当前章节生成结果比较与草稿应用控制器');
assert.deepEqual(git('diff','--name-only',source.bootstrap,source.candidate).split('\n').sort(),source.candidateFiles.map(f=>f.path).sort());
const manifest=read(folder+'SOURCE_BOOTSTRAP.json');assert.equal(manifest.sourceCommit,'6f5067fe76f650361bb977ebb9a6a3f9efd23c89');
assert.equal(manifest.files.length,1210);assert.equal(hash(readFileSync(folder+'SOURCE_BOOTSTRAP.json')),'c4001dc973c5ed959eee687c3638012fe942cc96d12691fc0be82d9fca498269');
const tree=new Map(git('ls-tree','-r',source.bootstrap).split('\n').map(line=>{const [meta,path]=line.split('\t');return[path,meta.split(' ')];}));
for(const f of manifest.files)assert.deepEqual(tree.get(f.path),[f.mode,'blob',f.oid]);
for(const f of source.candidateFiles)assert.equal(hash(execFileSync('git',['show',source.candidate+':'+f.path],{stdio:['ignore','pipe','pipe']})),f.sha256,f.path);
for(const f of source.files)assert.equal(hash(readFileSync(f.path)),f.sha256,f.path);
for(const f of read('.artifacts/auto-ai-program-20261105/W26/protected.json'))assert.equal(hash(readFileSync(f.path)),f.sha256,f.path);
assert.equal(git('diff','--name-only','6f5067fe76f650361bb977ebb9a6a3f9efd23c89','--','apps/api/src','apps/api/prisma','packages/sdk/src','packages/contracts/src','package.json','pnpm-lock.yaml'),'');
const tasks=JSON.parse(execFileSync('/usr/local/bin/orca',['orchestration','task-list','--run','run_72ed314cead8','--json'],{maxBuffer:64*1024*1024})).result.tasks;
for(const id of source.completedDependencies)assert.equal(tasks.find(t=>t.id===id)?.status,'completed',id);
const messages=read('.artifacts/auto-ai-program-20261105/W26/AF235-worker-inbox.json').result.messages;
const message=messages.find(m=>m.id===source.originalStop);assert.ok(message);assert.match(message.body,/停止全部写入|STOP ALL WRITING/);
const payload=typeof message.payload==='string'?JSON.parse(message.payload):message.payload;
assert.equal(payload.taskId,'task_acf805cc57e8');assert.equal(payload.dispatchId,'ctx_527163ccf396');
for(const f of source.admissions){const text=readFileSync(f.path,'utf8');assert.equal(text.split('AF-235').length-1,f.literalCount);assert.equal(hash(readFileSync(f.path)),f.sha256);}
console.log(JSON.stringify({task:'AF-235',status:'PASS',exactStoppedCandidate:true,bootstrapBlobs:1210,
 originalApiSchemaSdkUnchanged:true,soleGenerationAndParentSave:true,exactAf235Admissions:true,ownerAcceptance:'PENDING'}));
