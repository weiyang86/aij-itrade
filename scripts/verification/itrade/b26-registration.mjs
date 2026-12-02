const effects={writes:['.artifacts/'],services:[],testDatabase:false,uniqueWriter:false};
const check=(id,command,verification)=>({id,kind:'check',command,files:[],verification:[verification],effects});
export const b26Registration={
  'IT-049-E':{title:'IT-B26-M 原型经营工作台装配与真实验收',prerequisites:[check('pinned-environment',[process.execPath,'scripts/verification/itrade/baseline-check.mjs','environment'],'Original independent Node24/pnpm')],steps:[
    check('real-react-and-original-controller',[process.execPath,'--test','apps/web/app/ai-itrade/_components/operating-cockpit/workspace.test.mjs','apps/web/app/ai-itrade/_components/operating-workspace/operating-workspace.test.mjs'],'Actual producer and React module layout, readonly, identity and original controller'),
    check('full-web-types',['pnpm','--filter','@aij/web','typecheck'],'Complete composed Web types'),
    check('original-shell-fence',[process.execPath,'--test','apps/web/app/ai-itrade/_components/shell/shell.test.cjs','apps/web/app/ai-itrade/_host/side-effect-fence.test.mjs'],'Original shared shell and download protections'),
    check('exact-lint',[process.execPath,'scripts/verification/itrade/b26-checks.mjs','lint'],'Exact B26 implementation and tools'),
    check('real-evidence',[process.execPath,'scripts/verification/itrade/b26-checks.mjs','evidence'],'Real original HTTP, native records, Web production build and zero model calls'),
  ]}
};
