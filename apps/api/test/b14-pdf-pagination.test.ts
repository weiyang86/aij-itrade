import "reflect-metadata";
import assert from "node:assert/strict";
import { test } from "node:test";
import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import type { ClientRequest } from "../src/client-auth/client-auth.security";
import type { BusinessAccessPort, BusinessScope } from "../src/plugins/ai-itrade/business-access";
import type { ITradeKnowledgeOwnerBridge } from "../src/plugins/ai-itrade/enterprise-knowledge-owner.bridge";
import type { ITradeBusinessFiles } from "../src/plugins/ai-itrade/business-files";
import { ITradePdfKnowledgeOwner } from "../src/plugins/ai-itrade/pdf-knowledge-owner.bridge";

test("PDF pagination materializes count and rows in one snapshot, including empty later pages", async () => {
  // SQL/owner ports only. Real PG + file lifecycle evidence is recorded separately.
  const member="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",file="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const content="Synthetic PDF source",checksum=createHash("sha256").update(content).digest("hex");
  let page=1, aggregateCalls=0, audits=0;
  const row={id:"cccccccc-cccc-4ccc-8ccc-cccccccccccc",fileId:file,checksum,documentId:"csyntheticdocument000000001",sourceRevision:1,
    parserVersion:"pdfjs-dist@6.5.438",pageCount:1,pages:[{page:1,start:0,end:content.length}],createdAt:"2026-11-30T09:00:00.000Z",fingerprint:checksum};
  const tx={ $queryRaw: async (sql:Prisma.Sql)=>{
    aggregateCalls++;assert.match(sql.sql,/WITH eligible AS MATERIALIZED/);assert.match(sql.sql,/count\(\*\).*FROM eligible/s);
    assert.match(sql.sql,/jsonb_agg.*FROM page_rows/s);assert.match(sql.sql,/f\.owner_id=p\.member_id/);
    return [{total:1,items:page===1?[row]:[]}];
  },auditLog:{create:async()=>{audits++;return {};}} } as unknown as Prisma.TransactionClient;
  const scope={tx,projectId:"business-project",enterpriseId:"enterprise",workspaceId:"workspace",memberId:member,
    role:"admin",recordVisibility:"enterprise",synthetic:true} satisfies BusinessScope;
  const access={run:async(_r,_action,selection,operation)=>{assert.equal(selection.event,"enterprise-knowledge.pdf-list");return operation(scope);}} as BusinessAccessPort;
  const knowledge={readAuthorizedVersion:async()=>({documentId:row.documentId,documentCode:"synthetic-pdf",title:"Synthetic",content}),
    documentVersion:async()=>({sourceChecksum:checksum,sourceFilename:"synthetic.pdf"})} as unknown as ITradeKnowledgeOwnerBridge;
  const files={readOwnForImport:async(s:BusinessScope,id:string)=>{assert.equal(s.memberId,member);assert.equal(id,file);
    return {asset:{id:file,originalName:"synthetic.pdf",mimeType:"application/pdf",size:content.length,checksum,status:"active"},bytes:Buffer.from(content)};
  }} as unknown as ITradeBusinessFiles;
  const owner=new ITradePdfKnowledgeOwner(access,knowledge,files,()=>"ai-itrade");
  const claims={sub:member,sessionId:"session",tokenVersion:1};
  const request={client:{id:member},clientClaims:claims} as unknown as ClientRequest;
  const context={request,claims,enterpriseId:"enterprise"};
  const first=await owner.list(context,{page:1,pageSize:20});assert.equal(first.total,1);assert.equal(first.items.length,1);assert.equal(aggregateCalls,1);assert.equal(audits,1);
  page=2;
  const later=await owner.list(context,{page:2,pageSize:20});assert.deepEqual(later,{page:2,pageSize:20,total:1,items:[]});assert.equal(aggregateCalls,2);
});
