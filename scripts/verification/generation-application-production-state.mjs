// Read-only observation of the actual production React owner's public stores.
// No window hook, fabricated view, DOM event, request, counter or controller is
// installed. Only safe synthetic document fields/booleans cross this boundary.
export const productionCompositionExpression = `(()=>{
 const element=document.querySelector('main.client-workspace-main');
 const key=element&&Object.keys(element).find(k=>k.startsWith('__reactFiber$'));
 let fiber=key&&element[key];
 for(let i=0;fiber&&i<100;i++,fiber=fiber.return){
  let hook=fiber.memoizedState;
  for(let j=0;hook&&j<100;j++,hook=hook.next){
   const value=hook.memoizedState;
   if(value?.manager?.getSnapshot&&value?.generation?.getSnapshot&&value?.sections?.getSnapshot&&value?.restore?.getSnapshot&&value?.exportStore?.getSnapshot)return value;
  }
 }
 return null;
})()`;

export const productionStateFunction = `(c=>{
 if(!c)return null;
 const m=c.manager.getSnapshot(),g=c.generation.getSnapshot(),s=c.sections.getSnapshot(),r=c.restore.getSnapshot(),e=c.exportStore.getSnapshot();
 return {comparison:!!g.application,confirmation:!!g.application?.confirmation,
  draft:m.editing&&m.detail&&(m.body!==m.detail.body||m.name!==m.detail.name)?m.body:null,
  privateCleared:!m.detail&&!m.body&&!m.name&&!m.code&&!m.historical&&!m.history.length&&!g.source&&!g.instruction&&!g.preview&&!g.application&&!g.run&&!s.index&&!s.replacement&&!s.comparison&&!s.selected&&!r.head&&!r.selected&&!(e.items?.length),
  recovery:!!m.recovery||!!r.locked||!!e.unknown,conflict:!!m.conflict,
  busy:!!m.busy||!!g.busy||!!r.busy||!!e.busy||!!s.busy,
  source:g.source?{start:g.source.start,end:g.source.end}:null,
  runId:g.run?.run.id??g.recovery?.request.id??null,
  pendingGeneration:!!g.recoveryPending,editing:!!m.editing,verifiedScope:!!m.scope,managerCurrent:c.manager.isCurrent?.()??true,
  documentId:m.detail?.id??null,saveRecovery:!!m.recovery,restoreRecovery:!!r.locked,exportRecovery:!!e.unknown};
})`;

export const productionStateExpression = `${productionStateFunction}(${productionCompositionExpression})`;

// Capture this exact owner BEFORE a real native event, then read its original
// stores after cleanup. The same JS world survives an in-page Next navigation.
export function nativeCleanupObservationExpression() {
  return `new Promise((resolve,reject)=>{
   const owner=${productionCompositionExpression},observe=${productionStateFunction};
   const before=observe(owner),timeOrigin=performance.timeOrigin;
   if(!before||before.privateCleared){reject(Error('REAL_PRIVATE_OWNER_REQUIRED_BEFORE_NATIVE_EVENT'));return;}
   const deadline=Date.now()+12000;
   const timer=setInterval(()=>{
    const state=observe(owner);
    if(state.privateCleared){clearInterval(timer);resolve({state,timeOrigin,path:location.pathname,focused:document.hasFocus(),hidden:document.hidden});}
    else if(Date.now()>deadline){clearInterval(timer);reject(Error('REAL_NATIVE_OWNER_RAM_NOT_CLEARED'));}
   },20);
  })`;
}
