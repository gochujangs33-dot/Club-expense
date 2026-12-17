'use strict';
// 별도 테스트 빌드와 127.0.0.1의 demo-club 규칙만 변경한다. 운영 빌드 설정은 수정하지 않는다.
const fs=require('fs'),path=require('path');
const {execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'..');
const temp=path.join(root,'tmp/region-verification');
const release=require('../js/region-release');
const expanded=process.argv[2]==='expanded';
if(!['expanded','locked'].includes(process.argv[2]))throw Error('expanded 또는 locked 검증 모드를 선택하세요.');
fs.mkdirSync(temp,{recursive:true});
execFileSync(process.execPath,['tools/build-hosting.js'],{cwd:root});
const file=path.join(temp,'rules.json');
if(expanded){
    release.national=true;
    Object.assign(release.areas,{naju:'나주',yeouido:'여의도'});
}
process.argv[2]=file;
require('../tools/build-database-rules');
const rules=fs.readFileSync(file,'utf8');
if(!expanded&&rules!==fs.readFileSync(path.join(root,'database.rules.json'),'utf8'))throw Error('배포 규칙과 생성본 불일치');
fs.writeFileSync(path.join(temp,'demo-release.json'),JSON.stringify(release));
fetch('http://127.0.0.1:9000/.settings/rules.json?ns=demo-club-default-rtdb',{
 method:'PUT',headers:{'Authorization':'Bearer owner','Content-Type':'application/json'},body:rules
}).then(async r=>{if(!r.ok)throw Error(await r.text());console.log(expanded?'에뮬레이터 전국 검증':'동탄 전용 잠금 검증')});
