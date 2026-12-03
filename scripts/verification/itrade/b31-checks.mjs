import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {existsSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
if(process.argv[2]==='lint'){
 const files=[...new Set((execFileSync('git',['diff','--name-only','21b598c50b69772c53efed3b420987503d93c4b0'],{encoding:'utf8'})+'\n'+execFileSync('git',['ls-files','--others','--exclude-standard'],{encoding:'utf8'})).trim().split('\n'))].filter(p=>/\.(ts|tsx|mjs)$/.test(p)&&existsSync(p));
 execFileSync('pnpm',['exec','eslint',...files,'--max-warnings=0'],{stdio:'inherit'});
}else if(process.argv[2]==='evidence'){
 for(const name of ['build','http','screens','accounting'])assert.equal(JSON.parse(readFileSync('.artifacts/itrade-test/B31-'+name+'.json')).status,'PASS',name);
 const b=JSON.parse(readFileSync('.artifacts/itrade-test/B31-build.json'));
 assert.equal(createHash('sha256').update(JSON.stringify(b.changedApplicationInputs.map(p=>[p,createHash('sha256').update(readFileSync(p)).digest('hex')]))).digest('hex'),b.inputSha256);
}else throw Error('Unknown B31 mode');
