'use strict';
const {seed,call}=require('./region-fixture');
const assert=require('node:assert/strict');
async function main(){
 const {chair,member,admin,naju,other,dev}=await seed();
 const local=await call('owner','clubRegistry');
 for(const p of [chair,member,admin,naju,other,dev]){
   await call(p.token,'national',null,p===dev?200:401);
   await call(p.token,'',{'national/marker':'변경'},401);
   await call(p.token,'nationalControl',{enabled:true},401);
   await call(p.token,'nationalControl',{uid:p.uid},401);
   await call(p.token,'',null,401);
   await call(p.token,'clubRegistry');
   await call(p.token,'regionalData/naju/clubRegistry');
 }
 await call(member.token,'globalSettings',{rules:{limit1:0}},401);
 await call(admin.token,'globalSettings',{rules:{limit1:0}},401);
 await call(naju.token,'globalSettings',{rules:{limit1:0}},401);
 await call(chair.token,'regionalData/naju/clubRegistry/same',{budget:1},401);
 await call(naju.token,'clubRegistry/same',{budget:1},401);
 await call(admin.token,'clubRegistry/same',{allowOverLimitSupport:true},401);
 await call(member.token,'regionOffices/dongtan',{chair:member.key},401);
 await call(naju.token,'regionOffices/naju',{chair:member.key},401);
 await call(naju.token,'regionOffices/naju/admins',{[other.key]:true});
 await call(other.token,'regionalData/naju/requests');
 await call(other.token,'regionalData/naju/clubRegistry/same',{allowOverLimitSupport:true},401);
 await call(naju.token,'regionalData/naju/clubRegistry/same',{allowOverLimitSupport:true});
 await call(naju.token,'regionOffices/naju',{['admins/'+other.key]:false,chair:other.key});
 await call(naju.token,'regionalData/naju/requests',null,401);
 await call(other.token,'regionalData/naju/requests');
 await call(chair.token,'regionOffices/dongtan',{chair:member.key});
 await call(chair.token,'regionOffices/dongtan',{chair:chair.key},401);
 await call(chair.token,'auditLogs',null,401);
 await call(member.token,'auditLogs');
 await call(member.token,'regionOffices/dongtan',{chair:chair.key});
 await call('owner','nationalControl',{enabled:true});
 try{
  await call(member.token,'national');
  await call(dev.token,'national');
  await call(dev.token,'national',{test:true},401);
  await call(dev.token,'nationalControl',{uid:dev.uid},401);
  await call(dev.token,'regionalData/naju/auditLogs');
  await call(dev.token,'regionalData/naju/requests');
  await call(dev.token,'regionalData/naju',{clubTotalBudget:10000},401);
  await call(chair.token,'national',null,401);
  await call(member.token,'users',null,401);
  for(const u of [chair,dev,member]){
   await call(u.token,'globalSettings',{rules:{limit1:31000},'yearlyRules/2026':{limit1:31000}});
  }
  for(const u of [admin,naju,other])await call(u.token,'globalSettings',{rules:{limit1:1}},401);
  await call(chair.token,'',{clubTotalBudget:10},401);
  await call(member.token,'national',{test:true});
  await call(member.token,'nationalControl',{enabled:true},401);
 } finally {await call('owner','nationalControl',{enabled:false})}
 await call(member.token,'national',null,401);
 assert.deepEqual(await call('owner','clubRegistry'),local);
 console.log('총회장 잠금, 해제, 재잠금 · 지역 권한 이관 및 타지역 예산 차단 통과');
}
main().catch(e=>{console.error(e);process.exitCode=1});
