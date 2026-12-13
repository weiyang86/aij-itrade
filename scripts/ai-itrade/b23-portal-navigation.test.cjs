const assert = require('node:assert/strict');
const test = require('node:test');
require('ts-node').register({transpileOnly:true,skipProject:true,compilerOptions:{module:'CommonJS',moduleResolution:'Node',target:'ES2020',esModuleInterop:true}});
const { portalWorkspaceNavigation } = require('../../apps/api/src/plugins/ai-itrade/portal-workspace-navigation.ts');
const { portalNavigationUrl } = require('../../apps/web/app/ai-itrade/_host/portal-navigation.ts');
const { shellNavigationGroups } = require('../../apps/web/app/ai-itrade/_components/shell/model.ts');
// Navigation unit fixtures only, not an API/authorization acceptance claim.
const context = (permissions = ['workspace.context.read']) => ({
  host:{sessionKey:'opaque-test-lifecycle',permissions,navigationItems:[{id:'overview',label:'工作区概览',href:'/ai-itrade',permission:'workspace.context.read'}]},
  enterprise:{rights:{view:true,operate:false,export:false}},records:[],
});
test('verified read context gets working business routes without granting operation/export',()=>{
  const input=context(),before=structuredClone(input),result=portalWorkspaceNavigation(input);
  assert.deepEqual(result.host.navigationItems.map(x=>x.id),['dashboard','analysis','communication']);
  assert.deepEqual(result.host.permissions,input.host.permissions);assert.deepEqual(result.enterprise.rights,{view:true,operate:false,export:false});assert.deepEqual(input,before);
  assert.ok(result.host.navigationItems.every(x=>input.host.permissions.includes(x.permission)));
});
test('query-only sees retrieval; catalog management remains independently required',()=>{
  const input=context(['workspace.context.read','workspace.knowledge.query']);
  const result=portalWorkspaceNavigation(input);
  assert.ok(result.host.navigationItems.some(x=>x.id==='rag'));assert.ok(!result.host.navigationItems.some(x=>x.id==='lakehouse'));
  const managed=portalWorkspaceNavigation(context([...input.host.permissions,'workspace.knowledge.manage']));
  assert.ok(managed.host.navigationItems.some(x=>x.id==='lakehouse'&&x.permission==='workspace.knowledge.manage'));
});
test('missing session, view or original context permission adds nothing',()=>{
  for(const edit of [x=>x.host.sessionKey=null,x=>x.enterprise.rights.view=false,x=>x.host.permissions=[]]){const input=context();edit(input);assert.equal(portalWorkspaceNavigation(input),input);}
});
test('repeated display projection is idempotent and grouping preserves exactly real authorized routes',()=>{
  const first=portalWorkspaceNavigation(context(['workspace.context.read','workspace.knowledge.query','workspace.knowledge.manage']));
  const second=portalWorkspaceNavigation(first);assert.deepEqual(first,second);
  const items=second.host.navigationItems.concat([{id:'knowledge',href:'/ai-itrade/enterprise-knowledge'},{id:'industry-catalog',href:'/ai-itrade/industry-catalog'},{id:'business-questions',href:'/ai-itrade/business-questions'}]);
  const groups=shellNavigationGroups(items),flattened=groups.flatMap(g=>[g.item.id,...g.children.map(x=>x.id)]);
  assert.deepEqual(flattened.sort(),items.map(x=>x.id).sort());
  assert.deepEqual(groups.find(x=>x.item.id==='rag').children.map(x=>x.id),['knowledge']);
  assert.deepEqual(groups.find(x=>x.item.id==='analysis').children.map(x=>x.id),['business-questions']);
});
test('enterprise navigation preserves actual record selector and hash without accepting external/traversal targets',()=>{
  const enterpriseId='25584760-4e63-5b97-ade6-0bfb654f1e75';
  assert.equal(portalNavigationUrl('/ai-itrade/rag?recordId=original#knowledge-index',enterpriseId),'/ai-itrade/rag?recordId=original&enterpriseId='+enterpriseId+'#knowledge-index');
  for(const href of ['https://evil.test/ai-itrade','//evil.test','javascript:alert(1)','/admin','/ai-itrade/../admin','/ai-itrade/%2e%2e/admin','/ai-itrade/%2f%2fevil','/ai-itrade\\evil'])assert.throws(()=>portalNavigationUrl(href,enterpriseId));
  for(const id of ['foreign','------------------------------------','',null])assert.throws(()=>portalNavigationUrl('/ai-itrade',id));
});
test('enterprise navigation accepts Prisma cuid selectors used by production enterprise ids',()=>{
  const cuid='cmx0123456789012345678901';
  assert.equal(portalNavigationUrl('/ai-itrade?tab=overview',cuid),'/ai-itrade?tab=overview&enterpriseId='+cuid);
  assert.equal(portalNavigationUrl('/ai-itrade/marketing#tasks',cuid),'/ai-itrade/marketing?enterpriseId='+cuid+'#tasks');
  for(const id of ['cmx012345678901234567890','Cmx0123456789012345678901','cmx01234567890123456789012','uuid-not-cuid','25584760-4e63-5b97-ade6'])assert.throws(()=>portalNavigationUrl('/ai-itrade',id));
});
