import 'reflect-metadata';
import test from 'node:test';
import assert from 'node:assert/strict';
import {ConfigService} from '@nestjs/config';
import {MenusService} from './menus.service';
import {MenuAvailabilityService} from './menu-availability.service';
import {ADMIN_CAPABILITY_PAGES} from './admin-capability-pages';
import {AuthorizationOverviewService} from '../authorization-overview/authorization-overview.service';
import {AuthorizationOverviewController} from '../authorization-overview/authorization-overview.controller';
import {PERMISSIONS_KEY} from '../common/decorators/permissions.decorator';
import {dependencyIssues,transitionIssues} from '../plugin-runtime/plugin-transition-check';
import type {PluginManifestV2} from '../plugin-runtime/plugin-manifest';

const config=new ConfigService({projectId:'synthetic',environment:'test',enabledPlugins:['ai-itrade','aij-ai'],capabilities:{storage:true}});
type Args=ConstructorParameters<typeof MenusService>;
function fixture(granted:string[],rows:unknown[]=[],enabled=['ai-itrade','aij-ai']){
 const tx={projectProfile:{findFirst:async()=>({id:'synthetic-project'})},pluginInstallation:{findMany:async()=>enabled.map(pluginCode=>({pluginCode}))},sysMenu:{findMany:async()=>rows}};
 return new MenusService({$transaction:async(fn:(value:typeof tx)=>unknown)=>fn(tx)} as unknown as Args[0],{resolveInTransaction:async()=>({effectivePermissions:granted})} as unknown as Args[1],{database:<T>(fn:()=>T)=>fn()} as unknown as Args[2],new MenuAvailabilityService(config),config);
}
test('actual menu owner discovers only composed, authorized and enabled pages without a write',async()=>{
 const pages=await fixture(['admin.config.manage','admin.runtime.read','plugin.ai-itrade.project.view']).mine('synthetic');
 assert.ok(pages.some(row=>row.path==='/auth/ai/models'));
 assert.ok(pages.some(row=>row.path==='/admin/plugins/ai-itrade'));
 assert.ok(!pages.some(row=>row.path==='/auth/roles'||row.path==='/auth/plugins'||row.path==='/auth/overview'));
 assert.equal((await fixture([]).mine('synthetic')).length,0);
 assert.ok(!(await fixture(['admin.config.manage'],[],[]).mine('synthetic')).some(row=>row.path==='/auth/ai/models'));
 assert.equal(new Set(ADMIN_CAPABILITY_PAGES.map(row=>row.path)).size,ADMIN_CAPABILITY_PAGES.length);
});
test('hidden, disabled, soft-deleted registrations and extra permission requirements are never revived',async()=>{
 for(const change of [{visible:false},{status:'disabled'},{deletedAt:new Date()}]){
 const row={id:'old',parentId:null,type:'menu',path:'/auth/menus',title:'original',permissionCode:'admin.menu.manage',pluginCode:null,sortOrder:0,visible:true,status:'active',deletedAt:null,...change};
 assert.ok(!(await fixture(['admin.menu.manage'],[row]).mine('synthetic')).some(item=>item.path===row.path));
 }
 assert.ok(!(await fixture(['admin.user.manage']).mine('synthetic')).some(row=>row.path==='/auth/overview'));
 assert.ok((await fixture(['admin.user.manage','admin.role.manage']).mine('synthetic')).some(row=>row.path==='/auth/overview'));
 const noStorage=new MenuAvailabilityService(new ConfigService({capabilities:{storage:false}}));assert.equal(noStorage.pageAvailable('/auth/files',null),false);
});
test('original plugin preflight rejects missing dependencies, enabled dependents and version drift',()=>{
 const m:PluginManifestV2={manifestVersion:2,code:'synthetic-plugin',name:'Synthetic',version:'1.0.0',coreVersionRange:'^0.1.0',dependencies:{'aij-ai':'^1.0.0'},optionalDependencies:{},permissions:[],menus:[],frontendRoutes:[],configSchema:{},migrations:[],lifecycle:{},events:[],jobs:[],featureFlags:[]};
 assert.equal(dependencyIssues(m,[],'enable',()=>true)[0].code,'DEPENDENCY_INACTIVE');
 assert.equal(transitionIssues(m,{pluginCode:m.code,status:'installed',version:'0.9.0'},'enable',[])[0].code,'VERSION_MISMATCH');
 assert.equal(transitionIssues(m,{pluginCode:m.code,status:'enabled',version:'1.0.0'},'disable',['synthetic-dependent'])[0].code,'ENABLED_DEPENDENTS');
 assert.deepEqual(transitionIssues(m,{pluginCode:m.code,status:'installed',version:'1.0.0'},'enable',[]),[]);
});
test('authorization overview serializes original identities, rechecks both permissions and never resolves disabled accounts',async()=>{
 type A=ConstructorParameters<typeof AuthorizationOverviewService>;let queries=0;const resolved:string[]=[];
 const users=[{id:'active',username:'account',realName:'Synthetic',status:'active',isSuperAdmin:false,userRoles:[{role:{id:'role',roleCode:'reader',roleName:'Reader',status:'active'}}]},{id:'disabled',username:'disabled',realName:'Disabled',status:'disabled',isSuperAdmin:false,userRoles:[]}];
 const tx={sysUser:{findMany:async()=>{queries++;return users;},count:async()=>2},sysRole:{count:async()=>1}};
 const permission={authorizeInTransaction:async(_tx:unknown,_id:string,codes:string[])=>{assert.deepEqual(codes,['admin.user.manage','admin.role.manage']);},resolveInTransaction:async(_tx:unknown,id:string)=>{resolved.push(id);return {roles:['reader'],effectivePermissions:['admin.log.read']};}};
 const service=new AuthorizationOverviewService({$transaction:async(fn:(v:typeof tx)=>unknown)=>fn(tx)} as unknown as A[0],{database:<T>(fn:()=>T)=>fn()} as unknown as A[1],permission as unknown as A[2]);
 const page=await service.list({page:1,pageSize:10},'operator');assert.equal(queries,1);assert.deepEqual(resolved,['active']);assert.equal(page.total,2);assert.equal(page.pageSize,10);assert.deepEqual(page.items[1].effectivePermissions,[]);assert.doesNotMatch(JSON.stringify(page),/passwordHash|accessToken|csrfToken/);
 assert.deepEqual(Reflect.getMetadata(PERMISSIONS_KEY,AuthorizationOverviewController),['admin.user.manage','admin.role.manage']);
 permission.authorizeInTransaction=async()=>{throw Error('permission denied');};await assert.rejects(service.list({page:1,pageSize:10},'denied'),/permission denied/);assert.equal(queries,1);
});
