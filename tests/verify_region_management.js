'use strict';
// 운영 프로젝트에는 연결하지 않는다. tests/region-server.js와 demo-club 전용.
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {seed,call}=require('./region-fixture');
const url='http://127.0.0.1:4187/';
const national=process.argv.includes('--national');
async function main(){
 const accounts=await seed(),manager=national?accounts.member:accounts.dev;
 const year=new Date().getFullYear();
 if(national)await call('owner','',{'nationalControl/enabled':true,['national/years/'+year]:{total:90000000}});
 const initial=await call('owner','clubRegistry');
 const browser=await chromium.launch({channel:'msedge',headless:true});
 const errors=[];
 async function page(){
   const p=await browser.newPage({viewport:{width:1440,height:900}});
   p.setDefaultTimeout(9500);
   p.on('pageerror',e=>errors.push(e.message));
   p.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
   await p.route('https://**',route=>route.abort());
   await p.goto(url);return p
 }
 async function login(p,u){
   await p.click('#na-login-email');await p.keyboard.press('Control+a');await p.keyboard.type(u.email);
   await p.click('#na-login-password');await p.keyboard.type(u.password);await p.click('#na-login-submit');
   await p.locator('#new-auth-modal').waitFor({state:'hidden'})
 }
 const p=await page(),f=p.frameLocator('#national-console');
 const edit=async name=>{
   await f.getByRole('button',{name:name+' 지역 수정',exact:true}).click();
   await f.locator('#region-editor').waitFor({state:'visible'})
 };
 const option=(q,id)=>q.locator('#na-new-region option[value="'+id+'"]');
 const save=async()=>{
   await f.locator('#region-save').click();
   await f.locator('#region-editor').waitFor({state:'hidden'});
   await f.locator('.office-panel table').waitFor();
 };
 try{
   const other=await page();
   await other.locator('[data-goto=new]').first().click();
   await option(other,'dongtan').waitFor({state:'attached'});
   await login(p,manager);await p.click('#national-open');
   await f.getByRole('button',{name:'지역·권한 관리'}).click();
   await f.locator('#add-region').click();
   assert.equal(await f.locator('#region-budget').isEditable(),national);
   await f.locator('#region-name').fill(' 동탄 ');
   await f.locator('#region-save').click();
   await f.locator('#region-error').filter({hasText:'같은 이름'}).waitFor();
   await f.locator('#region-name').fill('부산');await f.locator('#region-color').fill('#237eae');
   if(national)await f.locator('#region-budget').fill('2500000');
   await save();
   const catalog=await call('owner','regionCatalog');
   const id=Object.keys(catalog.items).find(k=>catalog.items[k].name==='부산');
   const root='regionalData/'+id+'/';
   assert.match(id,/^rg_[\w-]{20}$/);
   assert.equal(catalog.items[id].status,'preparing');
   assert.equal(await option(other,id).count(),0);
   await call(accounts.chair.token,'regionCatalog',{version:2,['items/'+id+'/status']:'active'},401);
   await call(accounts.admin.token,'regionCatalog',{version:2,['items/'+id+'/name']:'이름변경'},401);
   await call(accounts.chair.token,root+'globalHistory',null,401);
   await call(manager.token,'regionCatalog',{version:2,['items/'+id]:null},401);
   await call(manager.token,'regionCatalog',{version:2,['items/'+id+'/status']:'invalid'},401);
   await call(manager.token,'regionCatalog',{version:2,['items/'+id+'/color']:'red'},401);
   await call(manager.token,'regionCatalog',{version:1,['items/'+id+'/name']:'충돌'},401);
   await call(accounts.dev.token,root.slice(0,-1),{clubTotalBudget:999},401);
   if(national){
     assert.equal(await call('owner',root+'clubTotalBudget'),2500000);
     assert.equal(await call('owner',root+'yearlyClubTotalBudget/'+year),2500000)
   }
   console.log('지역 등록·중복명·동시 수정·예산 권한·비공개 데이터 차단 통과');
   await edit('부산');await f.locator('#region-name').fill('부산센터');
   await f.locator('#region-status').selectOption('active');await save();
   await option(other,id).waitFor({state:'attached'});
   assert.equal(await option(other,id).textContent(),'부산센터');
   const key='R'+Date.now(),name='신규회원'+key,email=key.toLowerCase()+'@mmm.com';
   await call('owner','settlements/000000/directory',{[name]:{id:key,ids:[key]}});
   await other.locator('#na-new-name').fill(name);
   await other.waitForFunction(()=>document.getElementById('na-new-empid').value!=='');
   await other.selectOption('#na-new-region',id);
   await other.fill('#na-new-email',email.split('@')[0]);
   for(const field of ['#na-new-password','#na-new-password2']){
     await other.click(field);await other.keyboard.type(manager.password)
   }
   await other.check('#na-new-consent');await other.click('#na-new-submit');
   await other.locator('#na-verify-confirm').waitFor();
   const codes=await (await fetch('http://127.0.0.1:9099/emulator/v1/projects/demo-club/oobCodes')).json();
   const oobCode=codes.oobCodes.find(c=>c.email===email).oobCode;
   const applied=await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:update?key=fake',{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({oobCode})});
   assert.equal(applied.status,200);
   await other.click('#na-verify-confirm');
   await other.locator('#na-login-email').waitFor();
   const uid=await call('owner','users/E'+key+'/migratedTo');
   assert.equal(await call('owner','users/'+uid+'/homeRegion'),id);
   const loginResult=await (await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake',{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password:manager.password,returnSecureToken:true})})).json();
   const regionUser={email,key:'E'+key,password:manager.password,token:loginResult.idToken};
   const local=await page();await login(local,regionUser);
   await local.locator('h1').filter({hasText:'부산센터'}).waitFor();
   assert.equal(await local.locator('#header-admin-mode-btn').isVisible(),false);
   await call(regionUser.token,root+'clubRegistry',{ski:{name:'스키',budget:0}});
   await p.locator('option[data-other-id="ski"]').waitFor({state:'attached'});
   await edit('부산센터');
   await f.locator('#region-chair').selectOption(regionUser.key);await save();
   await local.locator('#header-admin-mode-btn').waitFor();
   await call(regionUser.token,root+'clubRegistry/ski',{budget:100});
   await call(manager.token,'regionOffices/'+id,{chair:accounts.chair.key},401);
   await call(regionUser.token,root+'globalHistory',{a:{id:'a',clubId:'ski',settlementDate:year+'-01-02',finalSupportAmount:90,totalCost:100,totalSelfPay:10}});
   await edit('부산센터');assert.equal(await f.locator('#region-chair').isDisabled(),true);
   await f.locator('#region-status').selectOption('stopped');await save();
   await option(other,id).waitFor({state:'detached'});
   await local.locator('.region-paused').waitFor();
   await local.waitForTimeout(1600);
   await p.locator('option[data-other-id="ski"]').waitFor({state:'detached'});
   await call(regionUser.token,root+'globalHistory',{a:null},401);
   await call(regionUser.token,root+'clubRegistry/ski',{usedBudget:123},401);
   await call(regionUser.token,root+'settlements/'+regionUser.key,{test:1},401);
   await call(regionUser.token,root+'globalHistory',null,401);
   await edit('부산센터');await f.locator('#region-status').selectOption('active');await save();
   await option(other,id).waitFor({state:'attached'});
   assert.equal((await call(regionUser.token,root+'globalHistory/a')).finalSupportAmount,90);
   assert.equal((await call('owner','regionOffices/'+id)).chair,regionUser.key);
   assert.deepEqual(await call('owner','clubRegistry'),initial);
   assert.equal(Object.keys(await call('owner','regionManagementLog')).length,5);
   const chairChanges=Object.values(await call('owner','nationalAudit/'+year)||{});
   assert.equal(chairChanges.length,national?5:0);
   assert.ok(chairChanges.every(e=>e.kind==='region'&&e.by===manager.uid));
   await f.getByRole('button',{name:'지역별 분석'}).click();
   await f.locator('#scope').selectOption(id);
   assert.equal(await f.locator('.monthly canvas').first().evaluate(c=>c.ownerDocument.defaultView.Chart.getChart(c).data.datasets[0].backgroundColor),'#237EAE');
   await f.getByRole('button',{name:'지역·권한 관리'}).click();
   await f.locator('#scope').selectOption('');
   await edit('동탄');await f.locator('#region-status').selectOption('stopped');await save();
   await p.locator('.region-paused').waitFor({state:'attached'});
   await p.goto(url);await login(p,manager);
   await edit('동탄');await f.locator('#region-status').selectOption('active');await save();
   assert.deepEqual(await call('owner','clubRegistry'),initial);
   assert.deepEqual(errors,[]);
   console.log(national?'총회장':'개발자','가입 목록·클럽 선택 실시간 반영, 첫 회장 권한, 중지·재개, 색상 및 이력 보존 통과')
 }catch(err){
   console.log('브라우저 오류',errors,'화면',await f.locator('body').innerText({timeout:1500}).then(s=>s.slice(-450),()=>''));throw err
 }finally{await browser.close();await call('owner','nationalControl',{enabled:false})}
}
main().catch(e=>{console.error(e);process.exitCode=1});
