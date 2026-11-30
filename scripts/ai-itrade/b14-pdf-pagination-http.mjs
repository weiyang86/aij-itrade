import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {createB9TestHttp} from './b9-test-http.mjs';
assert.deepEqual(process.argv.slice(2),['--execute']);
const h=await createB9TestHttp(),base='/client/plugins/ai-itrade/pdf-knowledge/imports',enterpriseId=h.fixture.enterprises[0].id;
const require=createRequire(resolve(h.root,'apps/api/package.json'));
require('ts-node').register({project:resolve(h.root,'apps/api/tsconfig.json'),transpileOnly:true});
const {validatePage}=require(resolve(h.root,'apps/web/app/ai-itrade/_components/pdf-knowledge/model.ts'));
const scope={enterpriseId,memberId:h.actor(0).id};let stage='ready';
try{
  await h.anonymous('pdf_pagination_ready','/ready',200);await h.login(0);
  const pages=[];
  for(const page of [1,2,3,100]){
    const result=(await h.client(0,'pdf_actual_page_'+page,base+'?enterpriseId='+enterpriseId+'&page='+page+'&pageSize=2',200)).data;
    pages.push(validatePage(result,scope,page,2));
  }
  assert.equal(pages[3].items.length,0);assert.ok(pages[0].total>=4);
  stage='original_file_delete_vs_list';
  const form=new FormData();form.append('file',new Blob([readFileSync(resolve(h.root,'.artifacts/itrade-test/B14-pdf-samples/contract.pdf'))],{type:'application/pdf'}),'synthetic-pagination-race.pdf');
  const file=(await h.client(0,'pdf_race_upload','/client/files',201,{method:'POST',body:form})).data;
  const code='b14pdf-race-'+Date.now();
  const item=(await h.client(0,'pdf_race_import',base,201,{method:'POST',body:{enterpriseId,fileAssetId:file.id,documentCode:code,title:'合成并发删除验收资料',idempotencyKey:code}})).data;
  const [list]=await Promise.all([
    h.client(0,'pdf_list_while_original_delete',base+'?enterpriseId='+enterpriseId+'&page=1&pageSize=100',[200,403,404]),
    h.client(0,'pdf_original_delete_during_list','/client/files/'+file.id,200,{method:'DELETE'})]);
  if(list.response.status===200)validatePage(list.data,scope,1,100);
  const after=(await h.client(0,'pdf_after_original_delete',base+'?enterpriseId='+enterpriseId+'&page=1&pageSize=100',200)).data;
  validatePage(after,scope,1,100);assert.ok(!after.items.some(i=>i.id===item.id));
  await h.client(0,'pdf_deleted_original_source_refused',base+'/'+item.id+'/source?enterpriseId='+enterpriseId,[403,404]);
  writeFileSync(resolve(h.root,'.artifacts/itrade-test/B14-pdf-pagination-http.json'),JSON.stringify({status:'PASS',actualFrontendValidator:true,
    pages:pages.map(p=>({page:p.page,total:p.total,length:p.items.length})),concurrentListStatus:list.response.status,requests:h.requests},null,2));
  console.log(JSON.stringify({status:'PASS',requests:h.requests.length,concurrentListStatus:list.response.status}));
}catch(error){writeFileSync(resolve(h.root,'.artifacts/itrade-test/B14-pdf-pagination-failure.json'),JSON.stringify({status:'FAIL',stage,reason:error.message,requests:h.requests},null,2));console.error(JSON.stringify({status:'FAIL',stage,reason:error.message}));process.exitCode=1;}
