'use strict';
const assert=require('node:assert/strict');
const {seed,call}=require('./region-fixture');
async function main(){
 const {chair,member,admin,dev,naju}=await seed();
 await call('owner','nationalControl',{enabled:true,uid:member.uid});
 try{
  for(const u of [chair,member,admin,dev,naju]){
   const read=u===dev?200:401;
   await call(u.token,'national',null,read);
   await call(u.token,'nationalControl/uid',null,read);
   await call(u.token,'nationalControl',{uid:dev.uid},401);
   await call(u.token,'nationalControl',{enabled:true},401);
   await call(u.token,'national',{total:10},401);
   for (const area of ['naju','yeouido']){
    const base='regionalData/'+area+'/';
    const shared=['globalHistory','deletedHistoryIds','clubRegistry','yearlyClubRegistry','clubTotalBudget','yearlyClubTotalBudget','settlementRevision','requests','auditLogs','attendance'];
    for(const key of [...shared.map(k=>base+k),'regionOffices/'+area,'yearlyArchives/'+area,'regionMembers/'+area,'archiveIndex/'+area]){
     await call(u.token,key,null,read);
    }
    await call(u.token,base+'settlements/'+member.key,null,401);
    await call(u.token,'regionalData/'+area,null,401);
    await call(u.token,'budgetRequests/'+area,null,401);
    await call(u.token,'budgetRequests/'+area+'/test',{result:{amount:0}},401);
    await call(u.token,'yearlyArchives/'+area+'/2026',{test:true},401);
    await call(u.token,'regionMembers/'+area,{[naju.key]:null},401);
    await call(u.token,base+'requests/test',{read:true},401);
    await call(u.token,'regionalData/'+area+'/clubRegistry/same',{budget:500},401);
    await call(u.token,'regionalData/'+area,{globalHistory:{id:'demo'}},401);
    await call(u.token,'regionOffices/'+area,{chair:u.key},401);
   }
  }
  const path='nationalAudit/'+new Date().getFullYear();
  await call('owner',path,{old:{kind:'budget',summary:'기존 총회장 변경'}});
  assert.equal((await call(dev.token,path)).old.summary,'기존 총회장 변경');
  for(const u of [member,chair,admin])await call(u.token,path,null,401);
  await call(dev.token,path,{old:null},401);
  await call(dev.token,path,{fake:{by:dev.uid}},401);
  await call(chair.token,'globalSettings/rules',{limit1:30000});
  await call(member.token,'globalSettings/rules',{limit1:999},401);
  await call(admin.token,'clubRegistry/same',{budget:10},401);
  await call(chair.token,'clubRegistry/same',{allowOverLimitSupport:true});
  await call(chair.token,'clubRegistry/same',{closed:true});
  await call(member.token,'globalHistory',{blocked:{clubId:'same',id:10}},401);
  await call(chair.token,'clubRegistry/same',{closed:false});
  await call(chair.token,'regionOffices/dongtan',{chair:member.key});
  await call(chair.token,'regionOffices/dongtan',{chair:chair.key},401);
  await call(member.token,'regionOffices/dongtan',{chair:chair.key});
  assert.equal((await call(member.token,'clubRegistry/same')).budget,6000000);
  await call(dev.token,'regionMembers/unknown',null,401);
  await call(dev.token,'regionalData/unknown/globalHistory',null,401);
  await call('owner','users/'+dev.key,{role:'member',roleUpdatedAt:Date.now()});
  await call(dev.token,path,null,401);
  await call(dev.token,'national',null,401);
  await call(dev.token,'regionalData/naju/globalHistory',null,401);
  console.log('동탄 전용 공개 · 개발자 전국 조회, 미공개 지역 쓰기 차단 및 권한 회수 통과');
 }finally{await call('owner','nationalControl',{enabled:false})}
}
main().catch(e=>{console.error(e);process.exitCode=1});
