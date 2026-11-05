import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import test from 'node:test';
const require=createRequire(resolve('apps/api/package.json'));
require('reflect-metadata');
const {Module}=require('@nestjs/common'),{NestFactory}=require('@nestjs/core');
const {QiniuStorageAdapter,qiniuHash}=require(resolve('apps/api/dist/files/qiniu-storage.adapter.js'));
const {StorageReaderRouter}=require(resolve('apps/api/dist/files/storage-reader-router.js'));
const {STORAGE_READER}=require(resolve('apps/api/dist/files/storage-reader.port.js'));
const {FileContentService,FileContentError}=require(resolve('apps/api/dist/files/file-content.service.js'));
const options={productId:'aij-foundation',environment:'test',bucket:'synthetic-bucket',privateBucket:true,region:'z0',uploadOrigin:'https://up-z0.qiniup.com',managementOrigin:'https://rs-z0.qiniuapi.com',downloadOrigin:'https://files.example.com',allowedHosts:['up-z0.qiniup.com','rs-z0.qiniuapi.com','files.example.com']};
test('compiled Qiniu can be explicitly composed through the real Nest read port and content integrity owner',async()=>{
 const bytes=Buffer.from('AF147 synthetic compiled storage'),key='314b8a4e-6bd1-4bb7-9eb9-3f5843ae50fc',requests=[];
 const credentials={accessKey:'SyntheticAccessKey147',secretKey:'SyntheticSecretKey147'};
 const transport={send:async input=>{
  requests.push({method:input.method,host:new URL(input.url).hostname});
  if(new URL(input.url).hostname==='rs-z0.qiniuapi.com')return {status:200,headers:{'content-type':'application/json'},body:Buffer.from(JSON.stringify({fsize:bytes.length,hash:qiniuHash(bytes)}))};
  assert.equal(new URL(input.url).hostname,'files.example.com');assert.ok(new URL(input.url).searchParams.has('token'));
  return {status:200,headers:{'content-type':'application/octet-stream'},body:bytes};
 }};
 class ExplicitStorageHost{}
 Module({providers:[{provide:QiniuStorageAdapter,useFactory:()=>new QiniuStorageAdapter(options,async()=>credentials,{transport})},{provide:STORAGE_READER,useExisting:QiniuStorageAdapter},{provide:StorageReaderRouter,useFactory:reader=>new StorageReaderRouter([["qiniu:synthetic:v1",reader]]),inject:[STORAGE_READER]},FileContentService]})(ExplicitStorageHost);
 const app=await NestFactory.createApplicationContext(ExplicitStorageHost,{logger:false,abortOnError:false});
 try{
  const adapter=app.get(QiniuStorageAdapter);assert.equal(app.get(STORAGE_READER),adapter);
  const asset={storageType:"qiniu:synthetic:v1",objectKey:key,size:bytes.length,checksum:createHash('sha256').update(bytes).digest('hex')};
  assert.deepEqual(await app.get(FileContentService).read(asset),bytes);
  await assert.rejects(app.get(FileContentService).read({...asset,storageType:"local"}),e=>e instanceof FileContentError&&e.code==='unavailable');
  await assert.rejects(app.get(FileContentService).read({...asset,storageType:"qiniu:synthetic:v2"}),e=>e instanceof FileContentError&&e.code==='unavailable');
  assert.equal(requests.length,2);assert.ok(requests.every(r=>r.method==='GET'));
  await assert.rejects(app.get(FileContentService).read({...asset,checksum:'0'.repeat(64)}),e=>e instanceof FileContentError&&e.code==='corrupt');
 }finally{await app.close();}
});
