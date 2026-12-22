// 로컬 에뮬레이터에서만 월 경계, 지연 실행, 재실행, 보관본 대조를 검증한다.
'use strict';
const assert=require('node:assert/strict');
const {gunzipSync}=require('node:zlib');
const {call}=require('./region-fixture');
const {due,run,storeFor}=require('../tools/period-close');
const db=storeFor({
  get:async path=>({body:await call('owner',path.slice(1,-5))}),
  async put(key,data,options){
    const params=new URLSearchParams({ns:'demo-club-default-rtdb',...options.queryParams});
    const r=await fetch('http://127.0.0.1:9000'+key+'?'+params,{
      method:'PUT',headers:{authorization:'Bearer owner',...options.headers,'content-type':'application/json'},body:JSON.stringify(data)});
    if(!r.ok)throw Error(key+' '+r.status);
  }
});
(async()=>{
  const jan=Date.parse('2027-01-01T00:05:00+09:00'),march=Date.parse('2027-03-01T00:05:00+09:00');
  assert.equal(due(jan-1).length,0);
  assert.deepEqual(due(jan).map(x=>x.key),['!auto-2026-12','!auto-2026-year']);
  assert.equal(due(Date.parse('2028-02-29T23:59:59+09:00')).at(-1).key,'!auto-2028-01');
  const e={clubId:'c',clubName:'동탄',settlementDate:'2026-12-31',finalSupportAmount:60000,totalSelfPay:20000,
    attendees:[{employeeId:'111'}],memberCount:1,nonMemberCount:2,eventPhotos:['제외'],expenseItems:[{amount:80000,category:'EVENT',receiptImage:'제외'}]};
  const y={c:{name:'동탄',budget:125000,priorUsed:5000}};
  await call('owner','',{regionCatalog:null,regionManagementLog:null,yearlyArchives:null,archiveIndex:null,
    yearlyClubRegistry:{2026:y,2027:y},yearlyClubTotalBudget:{2026:125000,2027:200000},deletedHistoryIds:{deleted:true},
    globalHistory:{dec:e,deleted:e,jan:{...e,settlementDate:'2027-01-05'},feb:{...e,settlementDate:'2027-02-28'},
      upcoming:{...e,settlementDate:'2027-03-01'}}});
  const before=await db.get('globalHistory');
  assert.equal((await run(db,jan-1)).created,0);
  assert.equal((await run(db,jan)).created,2);
  const saved=await db.get('yearlyArchives/dongtan/2026');
  assert.equal(saved['!auto-2026-year'].manifest.summary.remaining,60000);
  const decoded=gunzipSync(Buffer.from(saved['!auto-2026-12'].parts.c0.data,'base64')).toString();
  assert.doesNotMatch(decoded,/제외/);assert.equal(JSON.parse(decoded).entries.length,1);
  await assert.rejects(db.create('yearlyArchives/dongtan/2026/!auto-2026-12',{replace:true}),/412/);
  await call('owner','archiveIndex/dongtan/2026',{'!auto-2026-year':null});
  assert.equal((await run(db,march)).created,2);
  assert.equal((await run(db,march)).created,0);
  const index=await db.get('archiveIndex/dongtan');
  assert.equal(index[2026]['!auto-2026-year'].support,65000);
  assert.equal(index[2027]['!auto-2027-01'].support,65000);
  const second=index[2027]['!auto-2027-02'];
  assert.deepEqual([second.support,second.unique,second.visits,second.count],[125000,1,6,2]);
  assert.deepEqual(await db.get('yearlyArchives/dongtan/2026'),saved);
  assert.deepEqual(await db.get('globalHistory'),before);
  await call('owner','',{archiveIndex:null,yearlyArchives:null});
  console.log('한국 시각 마감·윤년·연말본 분리·누락 복구·중복 저장 차단·이력 보존 검증 완료');
})().catch(e=>{console.error(e);process.exitCode=1});
