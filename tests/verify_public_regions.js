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
  const year=new Date().getFullYear(),path='nationalAudit/'+year;
  // 개발자도 준비 지역의 예산만 단독 수정하거나 기존 기록을 덮어쓸 수 없다.
  const edit=(y,by,event='-devbudgettest123456')=>{
    const prefix='national/years/'+y+'/',base='regionalData/naju/';
    return {
      'national/budgetWrite':{year:String(y),event},
      [prefix+'revision']:1,[prefix+'total']:90000000,[prefix+'dongtanLimit']:55000000,
      [prefix+'changes/'+event]:{role:'developer',by,at:{'.sv':'timestamp'},summary:'나주 추가 배정',total:90000000,changes:{naju:35000000}},
      [base+'yearlyClubTotalBudget/'+y]:35000000,[base+'clubTotalBudget']:35000000,[base+'settlementRevision']:1
    }
  };
  for(const user of [member,chair,admin,naju])await call(user.token,'',edit(year,user.uid),401);
  await call(dev.token,'regionalData/naju',{clubTotalBudget:35000000},401);
  await call(dev.token,'national/years/'+year,{total:90000000},401);
  await call(dev.token,'',edit(year-1,dev.uid),401);
  await call(dev.token,'',edit(year,member.uid),401);
  await call(dev.token,'',{...edit(year,dev.uid),'regionalData/naju/clubTotalBudget':30000001},401);
  await call(dev.token,'',{...edit(year,dev.uid),['national/years/'+year+'/dongtanLimit']:39000000},401);
  await call(dev.token,'',{...edit(year,dev.uid),['national/years/'+year+'/dongtanLimit']:56000000},401);
  await call(dev.token,'',{...edit(year,dev.uid),'regionalData/naju/clubRegistry/same/budget':1},401);
  assert.equal(await call('owner','national/years/'+year),null);
  await call(dev.token,'',edit(year,dev.uid));
  assert.equal(await call(chair.token,'national/years/'+year+'/dongtanLimit'),55000000);
  await call(admin.token,'national/years/'+year+'/dongtanLimit',null,401);
  await call(dev.token,'national/years/'+year+'/changes/-devbudgettest123456',{summary:'덮어쓰기'},401);
  await call(dev.token,'national/years/'+year+'/changes',{'-devbudgettest123456':null},401);
  await call(dev.token,'',edit(year,dev.uid),401);
  assert.equal(await call('owner',path),null);
  assert.equal(await call('owner','regionCatalog'),null);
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
  await call(dev.token,'',edit(year+1,dev.uid,'-devbudgettest654321'),401);
  console.log('비공개 예산 권한·변경 기록 검증과 미공개 지역 정산 차단 및 권한 회수 통과');
 }finally{await call('owner','nationalControl',{enabled:false})}
}
main().catch(e=>{console.error(e);process.exitCode=1});
