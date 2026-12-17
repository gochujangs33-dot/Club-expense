'use strict';
const assert=require('node:assert/strict');
const {seed,call}=require('./region-fixture');
async function main(){
 const {chair,member,admin,dev,naju}=await seed();
 await call('owner','nationalControl',{enabled:true,uid:member.uid});
 try{
  for(const u of [chair,member,admin,dev,naju]){
   await call(u.token,'national',null,401);
   await call(u.token,'nationalControl/uid',null,401);
   await call(u.token,'nationalControl',{enabled:true},401);
   await call(u.token,'national',{total:10},401);
   for (const area of ['naju','yeouido']){
    for(const key of ['regionalData/'+area+'/globalHistory','regionOffices/'+area,'regionalData/'+area+'/clubRegistry','yearlyArchives/'+area,'regionMembers/'+area]){
     await call(u.token,key,null,401);
    }
    await call(u.token,'regionalData/'+area+'/clubRegistry/same',{budget:500},401);
    await call(u.token,'regionalData/'+area,{globalHistory:{id:'demo'}},401);
    await call(u.token,'regionOffices/'+area,{chair:u.key},401);
   }
  }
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
  console.log('동탄 전용 공개 · 총회장 강제 잠금 및 미공개 지역 직접 접근 차단 통과');
 }finally{await call('owner','nationalControl',{enabled:false})}
}
main().catch(e=>{console.error(e);process.exitCode=1});
