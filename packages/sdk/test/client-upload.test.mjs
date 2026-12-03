import assert from 'node:assert/strict';
/* global FormData, File, Headers, AbortController */
import {test} from 'node:test';
import {clientUploadResponse} from '../src/client-upload.ts';
test('browser byte progress, original cookies/headers and confirmation response are separate',async()=>{
 const previous=globalThis.XMLHttpRequest,instances=[];
 globalThis.XMLHttpRequest=class{upload={};status=201;responseText='{"success":true,"data":{"id":"file"}}';headers={};constructor(){instances.push(this);}open(method,url){this.method=method;this.url=url;}setRequestHeader(k,v){this.headers[k]=v;}getResponseHeader(k){return k==='content-type'?'application/json':null;}send(body){this.body=body;}abort(){this.onabort?.();}};
 try{
  const events=[],body=new FormData();body.append('file',new File(['content'],'中文合同.pdf'));
  const pending=clientUploadResponse('/api/client/files',body,'POST',new Headers({'x-aij-workspace-id':'workspace'}),new AbortController().signal,e=>events.push(e));
  const xhr=instances[0];
  assert.equal(xhr.withCredentials,true);assert.equal(xhr.body,body);assert.equal(xhr.headers['content-type'],undefined);
  xhr.upload.onprogress({loaded:25,total:100,lengthComputable:true});xhr.upload.onprogress({loaded:100,total:100,lengthComputable:true});
  let resolved=false;pending.then(()=>resolved=true);await Promise.resolve();assert.equal(resolved,false,'100% bytes is not saved metadata');
  xhr.onload();const response=await pending;assert.equal(response.status,201);assert.deepEqual(events,[{loaded:0,total:null},{loaded:25,total:100},{loaded:100,total:100}]);
  assert.equal((await response.json()).data.id,'file');
 }finally{globalThis.XMLHttpRequest=previous;}
});
test('cancellation rejects without manufacturing an authentication error or success',async()=>{
 const previous=globalThis.XMLHttpRequest,instances=[];
 globalThis.XMLHttpRequest=class{upload={};constructor(){instances.push(this);}open(){}setRequestHeader(){}send(){}abort(){this.onabort?.();}};
 try{const signal=new AbortController(),pending=clientUploadResponse('/api/client/files',new FormData(),'POST',new Headers(),signal.signal,()=>{});signal.abort();await assert.rejects(pending,e=>e.name==='AbortError');assert.equal(instances[0].upload.onprogress,null);}finally{globalThis.XMLHttpRequest=previous;}
});
