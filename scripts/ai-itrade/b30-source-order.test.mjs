import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import test from 'node:test';
const require=createRequire(import.meta.url);
require('ts-node').register({project:'apps/api/tsconfig.json',transpileOnly:true,compilerOptions:{module:'commonjs',moduleResolution:'node'}});
const {ITradeMarketingPlanSources}=require('../../apps/api/src/plugins/ai-itrade/marketing-plan-source.bridge.ts');
test('source candidates sort all currently authorized versions before pagination, without changing actor or projecting body',async()=>{
 const calls=[],source=(id,savedAt,kind='private')=>({documentId:id,sourceRevision:1,savedAt,kind,publicationId:kind==='shared'?'publication-1':undefined,
  title:id,content:'Private unprojected body',sourceChecksum:'a'.repeat(64),authorMemberId:'author',fileId:null,fileChecksum:null,parserVersion:null,pages:[]});
 const rows=[source('old','2026-11-01T00:00:00Z'),source('new','2026-12-03T00:00:00Z'),source('shared','2026-12-02T00:00:00Z','shared')];
 const bridge=new ITradeMarketingPlanSources({candidates:async(...args)=>{calls.push(args);return rows;}},{});
 const context={memberId:'real-caller',enterpriseId:'enterprise-A',workspaceId:'workspace-A'};
 const first=await bridge.list(context,1,2),second=await bridge.list(context,2,2);
 assert.deepEqual(first.items.map(x=>x.documentId),['new','shared']);assert.deepEqual(second.items.map(x=>x.documentId),['old']);
 assert.equal(first.total,3);assert.equal(second.total,3);assert.equal(first.page,1);assert.equal(first.pageSize,2);
 assert.deepEqual(rows.map(x=>x.documentId),['old','new','shared'],'Original owner array unchanged');
 assert.equal(calls[0][0].memberId,'real-caller');assert.equal(calls[0][0].visibility,'own');assert.equal(calls[0][1],'query');
 assert.equal('content' in first.items[0],false);assert.equal('savedAt' in first.items[0],false);assert.equal(first.items[1].publicationId,'publication-1');
});
