const effects={writes:[".artifacts/"],services:[],testDatabase:false,uniqueWriter:false};
const step=(id,mode,description)=>({id,kind:"check",command:[process.execPath,"scripts/verification/itrade/b47-checks.mjs",mode],files:[],verification:[description],effects});
const prerequisites=[{id:"pinned-environment",kind:"check",command:[process.execPath,"scripts/verification/itrade/baseline-check.mjs","environment"],files:[],verification:["Original pinned isolated installation"],effects}];
export const b47Registration={
  "IT-069-A":{title:"IT-B47 跨境沟通本地渠道与会话体验",prerequisites,steps:[step("local-channel-contract-and-native","A","Same compiled application, 36 passing targets and native three-channel browsing; live boundary preserved")]},
  "IT-069-B":{title:"IT-B47 经营工作台风险与待办真实汇总",prerequisites,steps:[step("authorized-summary-target-and-http","B","7 API plus 24 web targets, true original-source summary and anonymous/cross-enterprise/input refusals")]},
  "IT-069-C":{title:"IT-B47 行业数据库专栏与前后台功能取证",prerequisites,steps:[step("front-and-admin-native-evidence","C","Original imported sources, native industry browsing and actual Admin config CAS/CSRF/origin/permissions; scoped lint")]},
  "IT-069-M":{title:"IT-B47 软测文档修订与本机集成验收",prerequisites,steps:[step("build-original-data-and-revised-document","M","Same production build, original data/cost preservation and final revised Word render")]},
};
