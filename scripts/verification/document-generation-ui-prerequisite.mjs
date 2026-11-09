import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
const read=path=>JSON.parse(readFileSync(path,'utf8'));
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const git=(...args)=>execFileSync('git',args,{encoding:'utf8',stdio:['ignore','pipe','pipe'],maxBuffer:64*1024*1024}).trim();
const folder='docs/planning/auto-ai-program-20261105/W25/',source=read(folder+'AF-233-ROOT_SOURCES.json');
assert.equal(git('branch','--show-current'),'dev');assert.equal(resolve(git('rev-parse','--git-dir')),resolve(git('rev-parse','--git-common-dir')));
assert.equal(git('remote','get-url','origin'),'git@github.com:weiyang86/aij-foundation.git');
// Owner explicitly synchronized the verified parent to cloud dev on 2026-11-09.
// Candidate/bootstrap provenance below remains pinned to the original W25 snapshot.
assert.equal(source.parentCommit,'8ba3d30271db8862798665fd81480cc6f573e696');
assert.equal(git('rev-parse','origin/dev'),source.parentCommit);
const tasks=JSON.parse(execFileSync('/usr/local/bin/orca',['orchestration','task-list','--run','run_72ed314cead8','--json'],{maxBuffer:32*1024*1024})).result.tasks;
for(const id of source.completedDependencies)assert.equal(tasks.find(t=>t.id===id)?.status,'completed',id);
assert.equal(source.originalStop,'msg_8035f80480ae');assert.equal(source.candidate,'41a263e8d77e043a31a5dcd767c9311336c2cae3');
assert.equal(git('rev-parse',source.candidate+'^'),source.bootstrap);assert.equal(git('show','-s','--format=%s',source.candidate),'接入文档章节生成面板与显式恢复');
assert.deepEqual(git('diff','--name-only',source.bootstrap,source.candidate).split('\n').sort(),source.candidateFiles.map(f=>f.path).sort());
assert.equal(hash(readFileSync(folder+'SOURCE_BOOTSTRAP.json')),'105443376feda721bcc0196921333f655a9f0f9aeb0a6d4c8dea7664e0bb7001');
const manifest=read(folder+'SOURCE_BOOTSTRAP.json');assert.equal(manifest.files.length,1112);
const tree=new Map(git('ls-tree','-r',source.bootstrap).split('\n').map(line=>{const [meta,path]=line.split('\t');return [path,meta.split(' ')];}));
for(const file of manifest.files)assert.deepEqual(tree.get(file.path),[file.mode,'blob',file.oid]);
for(const file of source.files)assert.equal(hash(readFileSync(file.path)),file.sha256,file.path);
for(const file of source.candidateFiles)assert.equal(hash(execFileSync('git',['show',source.candidate+':'+file.path],{stdio:['ignore','pipe','pipe']})),file.sha256,file.path);
for(const file of read('.artifacts/auto-ai-program-20261105/W25/protected.json'))assert.equal(hash(readFileSync(file.path)),file.sha256,file.path);
git('merge-base','--is-ancestor',source.parentCommit,'HEAD');assert.equal(git('show','-s','--format=%s',source.parentCommit),'实现文档章节生成预览与任务控制器');
assert.equal(git('diff','--name-only',source.parentCommit,'--','apps/api/src','apps/api/prisma','packages/sdk/src','packages/contracts/src','package.json','pnpm-lock.yaml'),'');
for(const file of source.sharedAdmissions) { assert.equal(readFileSync(file.path,'utf8').split(file.literal).length-1,file.count,file.path); assert.equal(hash(readFileSync(file.path)),file.sha256,file.path); }
for(const file of source.parentSources) assert.equal(hash(readFileSync(file)),hash(execFileSync('git',['show',source.parentCommit+':'+file],{stdio:['ignore','pipe','pipe']})),file);
console.log(JSON.stringify({task:'AF-233',status:'PASS',explicitStoppedCandidate:true,immutableBlobs:1112,realI231I232:true,originalApiSchemaSdkUnchanged:true,realProductionNativeProof:'REQUIRED_REGISTERED_NOT_SKIPPABLE',ownerAcceptance:'PENDING'}));
