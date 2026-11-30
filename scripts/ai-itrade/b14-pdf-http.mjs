// Root-only original file -> real PDF parser -> original knowledge/version acceptance.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createB9TestHttp } from './b9-test-http.mjs';
assert.deepEqual(process.argv.slice(2), ['--execute']);
const h = await createB9TestHttp(), require = createRequire(resolve(h.root,'apps/api/package.json'));
const PDFDocument = require('pdfkit'), a=h.fixture.enterprises[0], b=h.fixture.enterprises[1];
const base='/client/plugins/ai-itrade/pdf-knowledge/imports', qs='?enterpriseId='+a.id, checks=[], imports=[];
const token=randomUUID().slice(0,8), samples=resolve(h.root,'.artifacts/itrade-test/B14-pdf-samples'); mkdirSync(samples,{recursive:true});
let stage='ready',sequence=0,temporary;
const pass=name=>checks.push({name,status:'PASS'});
async function pdf(pages, options={}) {
  const doc=new PDFDocument(options), chunks=[];
  const done=new Promise((yes,no)=>{doc.on('data',v=>chunks.push(v));doc.on('end',()=>yes(Buffer.concat(chunks)));doc.on('error',no);});
  pages.forEach((text,i)=>{if(i)doc.addPage();if(text)doc.text(text);});doc.end();return done;
}
async function upload(name,bytes,actor=0) {
  const body=new FormData();body.append('file',new Blob([bytes],{type:'application/pdf'}),name+'.pdf');
  return (await h.client(actor,'pdf_upload_'+(++sequence),'/client/files',201,{method:'POST',body})).data;
}
const create=(name,input,status=201,actor=0)=>h.client(actor,name,base,status,{method:'POST',body:input});
const input=(file,suffix)=>({enterpriseId:a.id,fileAssetId:file.id,documentCode:'b14pdf-'+token+'-'+suffix,title:'合成 '+suffix+' PDF',idempotencyKey:'b14pdf:'+token+':'+suffix});
try {
  await h.anonymous('pdf_ready','/ready',200);for(const actor of [0,1,2,4,5])await h.login(actor);
  await h.anonymous('pdf_anon_list',base+qs,401);
  await h.client(0,'pdf_cross_enterprise_list',base+'?enterpriseId='+b.id,403);
  await h.client(2,'pdf_no_manage_list',base+qs,403);
  stage='real-three-synthetic-pdfs';
  for(const [kind,pages] of [
    ['contract',['B14 SYNTHETIC CONTRACT '+token+'. Product: textile. Warranty: ten years. Delivery: thirty days.', 'B14 SYNTHETIC CONTRACT page two. Payment: USD 120 after inspection.']],
    ['packing',['B14 SYNTHETIC PACKING LIST '+token+'. Product: sample textiles. Packages: twelve cartons. Net weight: 24 kg.']],
    ['invoice',['B14 SYNTHETIC INVOICE '+token+'. Invoice total: USD 120. Quantity: twelve. Unit price: USD 10.']]]) {
    const bytes=await pdf(pages);writeFileSync(resolve(samples,kind+'.pdf'),bytes);
    const file=await upload(kind+'-'+token,bytes), body=input(file,kind);
    const item=(await create('pdf_import_'+kind,body)).data;imports.push({kind,item,input:body});
    assert.equal(item.file.id,file.id);assert.equal(item.sourceRevision,1);assert.equal(item.pageCount,pages.length);
    const source=(await h.client(0,'pdf_source_'+kind,base+'/'+item.id+'/source'+qs,200)).data;
    assert.equal(source.file.checksum,item.file.checksum);assert.match(source.content,new RegExp(token));
    source.pages.forEach((range,i)=>{assert.equal(range.page,i+1);assert.ok(source.content.slice(range.start,range.end).includes('SYNTHETIC'));});
    const replay=(await create('pdf_replay_'+kind,body)).data;assert.equal(replay.id,item.id);assert.equal(replay.idempotentReplay,true);
    const original=(await h.client(0,'pdf_original_version_'+kind,'/client/plugins/ai-itrade/enterprise-knowledge/documents/'+item.documentId+'/versions/1'+qs,200)).data;
    assert.equal(original.content,source.content);assert.equal(original.sourceChecksum,item.file.checksum);
    const search=(await h.client(0,'pdf_search_'+kind,'/client/plugins/ai-itrade/enterprise-knowledge/query',201,{method:'POST',body:{enterpriseId:a.id,query:kind==='packing'?'PACKING cartons':kind==='invoice'?'INVOICE quantity':'CONTRACT warranty'}})).data;
    assert.ok(search.citations.some(c=>c.documentId===item.documentId));
  }
  pass('three_real_pdf_files_original_knowledge_text_pages_search_and_idempotency');
  const first=imports[0],id=first.item.id;
  await create('pdf_same_key_changed_title',{...first.input,title:'Different request'},409);
  await create('pdf_client_forged_text',{...first.input,content:'forged'},400);
  await create('pdf_forged_enterprise',{...first.input,enterpriseId:b.id},403);
  await create('pdf_cross_user_file',{...first.input,documentCode:'b14pdf-'+token+'-foreign',idempotencyKey:'b14pdf:'+token+':foreign'},403,1);
  for(const actor of [1,2,5])await h.client(actor,'pdf_cross_user_read_'+actor,base+'/'+id+'/source'+qs,[403,404]);
  await h.client(0,'pdf_missing_import',base+'/'+randomUUID()+qs,404);
  await h.client(0,'pdf_page_two',base+qs+'&page=2&pageSize=100',200);
  pass('original_own_file_scope_cross_enterprise_cross_user_missing_and_forged_body_denials');
  stage='parse-rejections-no-document';
  for(const [kind,bytes,code] of [
    ['damaged',Buffer.from('%PDF-1.7\nnot a real PDF\n%%EOF'),'PDF_DAMAGED'],
    ['blank',await pdf(['']),'PDF_NO_TEXT'],
    ['encrypted',await pdf(['B14 synthetic protected document'],{userPassword:'synthetic-only'}),'PDF_ENCRYPTED'],
    ['overpages',await pdf(Array.from({length:21},(_,i)=>'B14 synthetic page '+i)),'PDF_PAGE_LIMIT']]) {
    const file=await upload(kind+'-'+token,bytes),body=input(file,kind);
    const failed=await create('pdf_reject_'+kind,body,400);
    assert.equal(failed.response.headers.get('x-aij-error-code'),code);
    assert.equal((await h.sql('SELECT id FROM ai_knowledge_document WHERE document_code=$1',[body.documentCode])).rowCount,0);
    assert.equal((await h.sql('SELECT id FROM ai_itrade_pdf_knowledge_import WHERE file_asset_id=$1',[file.id])).rowCount,0);
  }
  pass('real_damaged_blank_encrypted_overpages_codes_and_no_partial_documents');
  stage='audit-rollback';
  const fn='b14_pdf_'+randomUUID().replaceAll('-',''), cid=h.invocation+'_pdf_audit_failure';temporary={fn};
  await h.sql(`CREATE FUNCTION public.${fn}() RETURNS trigger LANGUAGE plpgsql AS $b14$ BEGIN
    IF NEW.module='aij-ai' AND NEW.action='ai_knowledge_document_imported' AND NEW.request_summary->>'correlationId'='${cid}'
      THEN RAISE EXCEPTION 'B14 synthetic PDF audit failure'; END IF; RETURN NEW; END; $b14$`);
  await h.sql(`CREATE TRIGGER ${fn} BEFORE INSERT ON public.audit_log FOR EACH ROW EXECUTE FUNCTION public.${fn}()`);
  const rollback={...first.input,documentCode:'b14pdf-'+token+'-rollback',idempotencyKey:'b14pdf:'+token+':rollback'};
  await create('pdf_audit_failure',rollback,503);
  assert.equal((await h.sql('SELECT id FROM ai_knowledge_document WHERE document_code=$1',[rollback.documentCode])).rowCount,0);
  assert.equal((await h.sql('SELECT id FROM ai_itrade_pdf_knowledge_import WHERE idempotency_key=$1',[rollback.idempotencyKey])).rowCount,0);
  await h.sql(`DROP TRIGGER ${fn} ON public.audit_log`);await h.sql(`DROP FUNCTION public.${fn}()`);temporary=null;
  pass('original_import_and_business_metadata_same_transaction_audit_failure_rollback');
  stage='persistent-readback';
  await h.login(0,true);
  const list=(await h.client(0,'pdf_relogin_list',base+qs,200)).data;assert.ok(imports.every(x=>list.items.some(i=>i.id===x.item.id)));
  for(const x of imports)assert.equal((await h.client(0,'pdf_relogin_'+x.kind,base+'/'+x.item.id+qs,200)).data.documentId,x.item.documentId);
  const audits=await h.sql("SELECT action,resource_id FROM audit_log WHERE module='aij-ai' AND action='ai_knowledge_document_imported' AND resource_id=ANY($1::text[])",[imports.map(x=>x.item.documentId)]);
  assert.equal(audits.rowCount,3);
  const fileAudits=await h.sql("SELECT action FROM audit_log WHERE module='files' AND resource_id=$1",[first.item.file.id]);assert.ok(fileAudits.rowCount>0);
  pass('relogin_exact_versions_and_original_file_knowledge_business_audit');
  h.persist('B14-pdf-reference.json',{imports,samples,token});
  writeFileSync(resolve(h.root,'.artifacts/itrade-test/B14-pdf-http.json'),JSON.stringify({status:'PASS',stage,checks,requests:h.requests,imports,modelRequests:0},null,2));
  console.log(JSON.stringify({status:'PASS',checks:checks.length,requests:h.requests.length,imports:imports.map(x=>({kind:x.kind,id:x.item.id,documentId:x.item.documentId,pages:x.item.pageCount})),modelRequests:0}));
} catch(error) {
  writeFileSync(resolve(h.root,'.artifacts/itrade-test/B14-pdf-http-failure.json'),JSON.stringify({status:'FAIL',stage,reason:error.message,checks,requests:h.requests,imports},null,2));
  console.error(JSON.stringify({status:'FAIL',stage,reason:error.message}));process.exitCode=1;
} finally {
  if(temporary){await h.sql(`DROP TRIGGER IF EXISTS ${temporary.fn} ON public.audit_log`);await h.sql(`DROP FUNCTION IF EXISTS public.${temporary.fn}()`);}
}
