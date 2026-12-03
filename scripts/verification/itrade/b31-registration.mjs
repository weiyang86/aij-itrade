const effects={writes:['.artifacts/'],services:[],testDatabase:false,uniqueWriter:false};
const step=(id,command,verification)=>({id,kind:'check',command,files:[],verification:[verification],effects});
const prerequisites=[step('pinned-project-environment',[process.execPath,'scripts/verification/itrade/baseline-check.mjs','environment'],'Original independent Node24 and locked pnpm')];
const web='apps/web/app/ai-itrade/_components/';
const apiTest=(id,files)=>step(id,['pnpm','--filter','@aij/api','exec','env','TS_NODE_PROJECT=tsconfig.test.json','node','--test','-r','ts-node/register',...files],'Actual owner/provider implementation, targeted test doubles explicitly not HTTP proof');
export const b31Registration={
 'IT-053-A':{title:'IT-B31-A 贸易工作区与AI等待体验',steps:[step('trade-ui-contracts',[process.execPath,'--test',web+'trade-workbench/trade-documents.test.mjs',web+'trade-workbench/trade-reports.test.mjs',web+'trade-workbench/trade-analysis/analysis.test.mjs',web+'trade-pdf-import/contract.test.mjs',web+'trade-collaboration/collaboration.test.mjs'],'Original persistence/CAS/privacy/production DTOs and changed views')]},
 'IT-053-B':{title:'IT-B31-B 真实贸易资讯与定时检索',steps:[apiTest('providers-and-settings',['src/plugins/ai-itrade/trade-news-feed/providers.test.ts'])]},
 'IT-053-C':{title:'IT-B31-C 企业资料统一对话问答',steps:[apiTest('original-owner-unified-and-regressions',['src/plugins/aij-ai/knowledge-application/owner.test.ts'])]},
 'IT-053-M':{title:'IT-B31-M 贸易知识体验集成验收',steps:[step('api-types',['pnpm','--filter','@aij/api','typecheck'],'Complete original API and test types'),step('web-types',['pnpm','--filter','@aij/web','typecheck'],'Composed host and retained original controls'),step('live-evidence',[process.execPath,'scripts/verification/itrade/b31-checks.mjs','evidence'],'Compiled application, actual feed/RAG/authorization and native UI'),step('targeted-lint',[process.execPath,'scripts/verification/itrade/b31-checks.mjs','lint'],'Exact changed and new JS/TS sources')]},
};
for(const value of Object.values(b31Registration))value.prerequisites=prerequisites;
