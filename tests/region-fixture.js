// 운영 호스트로 전환할 수 없는 로컬 Firebase 데모 전용.
'use strict';
const auth = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:';
const db = 'http://127.0.0.1:9000/';
const tag = Date.now();
async function user(name,key,area='dongtan',role='member'){
 const email='demo'+key.toLowerCase()+tag+'@mmm.com',password='Demo.Test123!';
 const res=await fetch(auth+'signUp?key=fake',{method:'POST',headers:{Authorization:'Bearer owner','Content-Type':'application/json'},body:JSON.stringify({email,password,emailVerified:true,returnSecureToken:true})});
 if(!res.ok)throw Error(await res.text());
 const login=await fetch(auth+'signInWithPassword?key=fake',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password,returnSecureToken:true})});
 const {localId:uid,idToken:token}=await login.json();
 if(!uid||!token)throw Error('테스트 인증 실패');
 const record={email,name,status:'approved',employeeId:key.replace(/^E/,'')};
 const acct={...record,migratedFrom:key,role};
 if(area!=='dongtan')acct.homeRegion=area;
 await call('owner','',{
  ['users/'+uid]:acct,['users/'+key]:{...record,role,isAdmin:role!=='member',migratedTo:uid},
  ['regionMembers/'+area+'/'+key]:{uid,name,legacyRole:role},['settlements/000000/directory/'+name]:{id:record.employeeId,count:0,ids:[record.employeeId]}
 });
 return {name,key,area,role,uid,token,email,password};
}
async function call(token,path,patch,code=200){
 const r=await fetch(db+path+'.json?ns=demo-club-default-rtdb'+(token==='owner'?'':'&auth='+encodeURIComponent(token)),{
 method:patch?'PATCH':'GET',headers:{'Content-Type':'application/json',...(token==='owner'?{Authorization:'Bearer owner'}:{})},body:patch?JSON.stringify(patch):undefined});
 if(r.status!==code)throw Error(path+' '+r.status+' 예상 '+code+' '+(await r.text()).slice(0,140));
 return r.json()
}
async function seed(){
 const chair=await user('동탄테스트','003645','dongtan','president'),admin=await user('관리자예시','E87651','dongtan','admin'),member=await user('일반예시','E87652');
 const naju=await user('나주테스트','E87653','naju'),other=await user('나주일반','E87654','naju');
 const dev=await user('개발예시','002531','dongtan','developer');
 const yr=new Date().getFullYear();
 const club={name:'골프클럽',budget:6000000,usedBudget:0,prizeUsed:0,regularMembers:[]};
 const regional={same:{...club,budget:4500000},second:{...club,name:'테니스',budget:1000000}};
 await call('owner','',{regionCatalog:null,regionManagementLog:null,budgetRequests:null,nationalAudit:null,nationalControl:{enabled:false,uid:member.uid},national:{marker:'잠금 검증'},regionOffices:{naju:{chair:naju.key}},
   clubRegistry:{same:club},clubTotalBudget:40000000,yearlyClubRegistry:{[yr]:{same:club}},yearlyClubTotalBudget:{[yr]:40000000},
   globalHistory:null,deletedHistoryIds:null,requests:null,'settlements/003645':null,'settlements/E87652':null,
   regionalData:{naju:{clubRegistry:regional,clubTotalBudget:30000000,yearlyClubRegistry:{[yr]:regional},yearlyClubTotalBudget:{[yr]:30000000}}},
   globalSettings:{rules:{limit1:30000,limit2:60000,limit3:120000,rate2:.2,rate3:.4,facilityLimit:85000,prizeLimit:500000,deduction4:85000}}});
 return {chair,admin,member,naju,other,dev}
}
module.exports={user,call,seed};
