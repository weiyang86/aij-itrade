import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
if(process.argv[2]==='lint'){
  const git=args=>execFileSync('git',args,{encoding:'utf8'});
  const files=[...new Set((git(['diff','--name-only','4a419571ceccd7a3b01e3d56d5a38d074102b97f'])+'\n'+git(['ls-files','--others','--exclude-standard'])).split('\n'))].filter(f=>/\.(?:tsx?|mjs|cjs)$/.test(f)&&!f.split('/').some(p=>p.startsWith('._')));
  execFileSync('pnpm',['exec','eslint',...files,'--max-warnings=0'],{stdio:'inherit'});
}else if(process.argv[2]==='evidence'){
  for(const name of ['http','native','build','accounting'])assert.equal(JSON.parse(readFileSync('.artifacts/itrade-test/B26-'+name+'.json')).status,'PASS');
  assert.equal(JSON.parse(readFileSync('.artifacts/itrade-test/B26-accounting.json')).newModelRequests,0);
}else throw Error('Unknown B26 check');
