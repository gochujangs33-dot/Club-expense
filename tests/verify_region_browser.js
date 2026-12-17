'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {seed,call}=require('./region-fixture');
const url='http://127.0.0.1:4187/';
const expanded=process.argv.includes('--national');
async function main(){
 const people=await seed();
 const browser=await chromium.launch({channel:'msedge',headless:true});
 const errors=[],p=await browser.newPage({viewport:{width:1440,height:900}});
 p.setDefaultTimeout(14000);
 p.on('pageerror',e=>{errors.push(e.message);console.error('pageerror',e.stack)});
 p.on('console',m=>{if(m.type()==='error'){errors.push(m.text());console.error(m.text())}if(m.type()==='warning')console.log(m.text().slice(0,155))});
 p.on('dialog',async d=>{console.log('팝업',d.message().slice(0,170));await d.dismiss()});
 await p.route('https://**',route=>route.abort());
 const click=s=>p.locator(s).first().click();
 const login=async (user,check=false)=>{
  await p.goto(url);
  if(check){
   await click('[data-goto=new]');
   assert.equal(await p.locator('#na-new-region option').count(),expanded?4:2);
   await click('[data-view=new] [data-goto=login]');
   await click('#na-open-legacy');await click('#nat-close');
  }
  await click('#na-login-email');await p.keyboard.press('Control+a');await p.keyboard.type(user.email);
  await click('#na-login-password');await p.keyboard.type(user.password);await click('#na-login-submit');
  await p.locator('#new-auth-modal').waitFor({state:'hidden'});
  await p.waitForFunction(()=>window.AppState?.isLoggedIn && Object.keys(AppState.clubRegistry).length);
  console.log(await p.locator('h1').first().innerText(),await p.locator('#login-status-badge').textContent());
  assert.equal(await p.locator('#national-open').isVisible(),user===people.dev)
 };
 try{
  const email='join'+Date.now()+'@mmm.com', employee='X'+Date.now(),sample='가입검증'+Date.now();
  await call('owner','settlements/000000/directory',{[sample]:{id:employee,ids:[employee]}});
  await p.goto(url);
  await click('[data-goto=new]');
  await p.locator('#na-new-name').fill(sample);
  await p.waitForFunction(()=>document.getElementById('na-new-empid').value!=='');
  await p.locator('#na-new-region').selectOption(expanded?'naju':'dongtan');
  await p.locator('#na-new-email').fill(email.split('@')[0]);
  for(const id of ['#na-new-password','#na-new-password2']){
    await click(id);await p.keyboard.type(people.member.password)
  }
  await p.locator('#na-new-consent').check();
  await click('#na-new-submit');
  await p.locator('#na-verify-confirm').waitFor({state:'visible'});
  const codes=await (await fetch('http://127.0.0.1:9099/emulator/v1/projects/demo-club/oobCodes')).json();
  const link=codes.oobCodes.find(c=>c.email===email);
  assert.ok(link);
  const applied=await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:update?key=fake',{
   method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({oobCode:link.oobCode})});
  assert.equal(applied.status,200);
  await click('#na-verify-confirm');
  await p.locator('#na-login-email').waitFor({state:'visible'});
  const acct=(await call('owner','users/E'+employee));
  assert.ok(acct.migratedTo);
  const profile=await call('owner','users/'+acct.migratedTo);
  assert.equal(profile.homeRegion,expanded?'naju':'dongtan');
  assert.equal(profile.consent.version,'v3');
  await login({email,password:people.member.password});
  assert.match(await p.locator('h1').first().innerText(),expanded?/나주/:/동탄/);
  await login(people.chair,true);
  await click('#header-admin-mode-btn');await click('#admin-tab-btn');
  await p.waitForTimeout(600);
  console.log(await p.locator('#regional-office').innerText());
  assert.ok(await p.locator('#regional-office').isVisible());
  await p.getByRole('button',{name:'연도별 보관 · 백업'}).click();
  await p.locator('#archive-pass').fill('Demo-qa-key-12345');
  const dlEvt=p.waitForEvent('download');
  await click('#archive-save');
  const archive=await dlEvt;
  assert.equal(await archive.failure(),null);
  await click('#archive-list');
  await p.locator('.archived-groups button').first().waitFor();
  await p.locator('.region-dialog input[type=file]').setInputFiles(await archive.path());
  await p.waitForFunction(()=>document.querySelector('.region-dialog pre').textContent.includes('검증 완료'));
  await click('#archive-close');
  await click('#header-admin-mode-btn');
  if(expanded){
  await p.waitForFunction(()=>document.querySelector('option[data-other-id="same"]'));
  await p.selectOption('#club-name-select','__regional__naju/same');
  const frame=p.frameLocator('iframe.regional-frame');
  await frame.locator('#new-auth-modal').waitFor({state:'hidden'});
  await p.waitForTimeout(900);
  if (!await p.locator('iframe.regional-frame').isVisible())console.log('전환 중',await p.evaluate(()=>[document.querySelector('#alert-modal')?.innerText,document.body.innerText.slice(-350)]));
  await p.locator('iframe.regional-frame').waitFor({state:'visible',timeout:3500});
  assert.equal(await frame.locator('#header-admin-mode-btn').isVisible(),false);
  assert.equal(await frame.locator('#club-name-select').inputValue(),'골프클럽');
  assert.match(await frame.locator('#club-progress-total').innerText(),/4,500,000/);
  const child=p.frames().find(f=>f.parentFrame()===p.mainFrame());
  const dtBefore=await call('owner','clubRegistry'),dirBefore=await call('owner','settlements/000000/directory');
  const verify=await child.evaluate(async()=>{
    AppState.attendees=[{employeeId:'87653',name:'나주테스트'}];
    AppState.memberCount=1;
    AppState.expenseItems=[{id:2,category:'FACILITY',description:'대관료',amount:150000,corporateAmount:85000,personalAmount:65000}];
    AppState.render();
    const v=SettlementCalculator.calculate(1,AppState.expenseItems,0,AppState.rules);
    if(!v._validation.valid)throw Error(JSON.stringify(v._validation));
    const file=await AppState.generateExcelFile();
    const zipped=await JSZip.loadAsync(file);
    const xml=await zipped.file('xl/worksheets/sheet2.xml').async('string');
    const doc=new DOMParser().parseFromString(xml,'application/xml');
    const cell=ref=>doc.querySelector('c[r="'+ref+'"] v')?.textContent;
    if(cell('K30')!=='85000'||cell('K24')!=='65000')throw Error('엑셀 지원금·자부담 확인 실패');
    return AppState.finalizeSettlement(true)
  });
  assert.equal(verify,true);
  const saved=await call('owner','regionalData/naju');
  assert.equal(saved.clubRegistry.same.usedBudget,85000);
  assert.equal(Object.values(saved.globalHistory)[0].finalSupportAmount,85000);
  assert.equal(saved.settlements[people.chair.key].settlementHistory[0].totalSelfPay,65000);
  assert.deepEqual(await call('owner','clubRegistry'),dtBefore);
  assert.deepEqual(await call('owner','settlements/000000/directory'),dirBefore);
  assert.equal(await call('owner','globalHistory'),null);
  await frame.locator('#club-name-select').selectOption('__home__');
  await p.locator('iframe.regional-frame').waitFor({state:'hidden'});
  }else{
    assert.equal(await p.locator('[data-other-region]').count(),0);
    assert.equal(await p.locator('#na-new-region').inputValue(),'dongtan');
    assert.equal(await p.locator('#national-open').isVisible(),false);
    await p.goto(url+'national/index.html');
    await p.getByText('이 화면을 볼 권한이 없습니다.').waitFor();
    assert.equal(await p.locator('main').isVisible(),false);
  }
  await login(people.admin);
  await click('#header-admin-mode-btn');await click('#admin-tab-btn');
  await p.waitForTimeout(300);
  assert.equal(await p.locator('#admin-save-rules-btn').isVisible(),false);
  assert.equal(await p.locator('#add-club-btn').isVisible(),false);
  await p.setViewportSize({width:390,height:844});
  if(expanded){
  await login(people.naju);
  assert.match(await p.locator('h1').first().innerText(),/나주/);
  await click('#header-admin-mode-btn');await click('#admin-tab-btn');
  await p.waitForTimeout(300);
  assert.equal(await p.locator('#admin-save-rules-btn').isVisible(),false);
  assert.equal(await p.locator('#regional-office').isVisible(),true);
  const folder=await p.evaluate(async()=>{
   const bundle=await RegionArchive.fetchYear('naju',new Date().getFullYear());
   const key='only-test-12345';
   const file=await RegionArchive.encode(bundle,key);
   const restored=await RegionArchive.verify(file,key);
   file[150]^=1;
   let corrupted=false;try{await RegionArchive.verify(file,key)}catch{corrupted=true}
   return [restored.summary.support,restored.summary.self,restored.summary.people.E87653,corrupted]
  });
  assert.deepEqual(folder,[85000,65000,1,true]);
  }

  await login(people.member);
  assert.equal(await p.locator('#header-admin-mode-btn').isVisible(),false);
  if(!expanded){
    await p.selectOption('#club-name-select','골프클럽');
    await p.waitForFunction(()=>AppState.clubId==='same');
    const deliveries=[];
    await p.route('https://script.google.com/**',async request=>{
     const payload=request.request().postDataJSON();
     deliveries.push([payload.to,payload.attachments.length,payload.attachments[0].name]);
     await request.fulfill({status:200,headers:{'access-control-allow-origin':'*'},contentType:'application/json',body:JSON.stringify({success:true})})
    });
    await p.evaluate(()=>{
      AppState.saveExcelToDevice=false;
      AppState.emailWebhookUrl='https://script.google.com/macros/s/test-only/exec';
      AppState.reportEmail='wrong@mmm.com';
      AppState.memberCount=1;AppState.attendees=[{name:'일반예시',employeeId:'87652'}];
      AppState.expenseItems=[{id:4,category:'EVENT',description:'정산검증',amount:80000,personalAmount:20000,corporateAmount:60000}];AppState.render()
    });
    await click('#send-email-btn');await p.locator('#confirm-modal-ok').waitFor();
    assert.ok((await p.locator('#confirm-modal-msg').innerText()).includes(people.member.email));
    const sent=p.waitForRequest('https://script.google.com/macros/s/test-only/exec');
    await click('#confirm-modal-ok');
    await sent;
    await p.waitForFunction(()=>!document.querySelector('#send-email-btn').disabled && AppState.expenseItems.length===0);
    await p.waitForTimeout(250);
    await p.locator('#confirm-modal-ok').waitFor({state:'visible'});
    assert.match(await p.locator('#confirm-modal-msg').innerText(),/정산.*완료/);
    await click('#confirm-modal-ok');
    assert.equal(deliveries.length,1);assert.equal(deliveries[0][0],people.member.email);
    assert.equal(deliveries[0][1],1);assert.match(deliveries[0][2],/\.xlsx$/);
    const entry=Object.values(await call('owner','globalHistory'))[0];
    assert.equal(entry.finalSupportAmount,60000);assert.equal(entry.totalSelfPay,20000);
    await p.evaluate(async id=>{
      const fields={finalSupportAmount:48000,totalCost:60000,totalSelfPay:12000,
       expenseItems:[{id:4,category:'EVENT',description:'수정검증',amount:60000,personalAmount:12000,corporateAmount:48000}]};
      await AppState.updateHistoryEntry(id,fields)
    },entry.id);
    assert.equal((await call('owner','clubRegistry/same')).usedBudget,48000);
    if(await p.locator('#confirm-modal-ok').isVisible()) await click('#confirm-modal-ok');
    await click('#history-tab-btn');
    await click('#history-container .club-usage-delete-button');
    await click('#confirm-modal-ok');
    await p.waitForFunction(()=>AppState.clubRegistry.same.usedBudget===0);
    await p.waitForTimeout(350);
    assert.equal(await call('owner','globalHistory'),null);
    assert.equal((await call('owner','clubRegistry/same')).usedBudget,0);
    console.log('인증 작성자 수신·엑셀 첨부 요청(모의 응답), 이력 등록·수정·삭제와 예산 복구 통과');
  }
  if(expanded){
   await call('owner','nationalControl',{enabled:true});
   try{
    await p.goto(url);await click('#na-login-email');await p.keyboard.type(people.member.email);
    await click('#na-login-password');await p.keyboard.type(people.member.password);await click('#na-login-submit');
    await click('#national-open');
    const portal=p.frameLocator('#national-console');
    await portal.locator('main').waitFor({state:'visible'});
    await portal.getByRole('button',{name:'차트',exact:true}).click();
    assert.equal(await portal.locator('.graphs section').count(),11);
    await portal.getByRole('button',{name:'예산 관리',exact:true}).click();
    await portal.getByRole('button',{name:'총예산 설정'}).click();
    await portal.locator('input[name=amount]').fill('100000000');
    await portal.locator('form [type=submit]').click();
    await portal.locator('dialog').waitFor({state:'hidden'});
    await portal.getByRole('button',{name:'추가 배정',exact:true}).first().click();
    await portal.locator('input[name=amount]').fill('2000000');
    await portal.locator('form [type=submit]').click();
    await portal.locator('dialog').waitFor({state:'hidden'});
    assert.equal(await call('owner','clubTotalBudget'),42000000);
    await portal.getByRole('button',{name:'예산 이동',exact:true}).first().click();
    await portal.locator('select[name=to]').selectOption('naju');await portal.locator('input[name=amount]').fill('1000000');
    await portal.locator('form [type=submit]').click();await portal.locator('dialog').waitFor({state:'hidden'});
    assert.equal(await call('owner','clubTotalBudget'),41000000);
    assert.equal(await call('owner','regionalData/naju/clubTotalBudget'),31000000);
    const year=new Date().getFullYear();
    assert.equal(await call('owner','national/years/'+year+'/total'),100000000);
    console.log('전사 총예산, 지역 추가 배정 및 지역 간 이동 검증 통과');
    await portal.locator('#report').click();
    const event=p.waitForEvent('download');
    await portal.locator('form [type=submit]').click();
    const dl=await event;
    console.log('전사 보고서',dl.suggestedFilename());
    assert.equal(await dl.failure(),null);
    await dl.saveAs('tmp/region-verification/test-live-report.pptx');
   }finally{
    await call('owner','nationalControl',{enabled:false});
    await p.locator('#national-console').waitFor({state:'detached'});
    await p.locator('#national-open').waitFor({state:'hidden'});
   }
  }
  const year=new Date().getFullYear();
  if(!expanded){
    await call('owner','regionalData/naju',{
     'globalHistory/test':{id:'test',clubId:'same',clubName:'골프클럽',settlementDate:year+'-02-01',
       creatorName:people.naju.name,totalCost:80000,finalSupportAmount:60000,totalSelfPay:20000,
       expenseItems:[{category:'EVENT',amount:80000}],attendees:[{employeeId:'87653',name:people.naju.name}]},
     'requests/test':{userName:people.naju.name,message:'나주 요청 확인',createdAt:Date.now(),read:false},
     auditLogs:Object.fromEntries(Array.from({length:31},(_,i)=>['log'+(i+10),{
       actorName:people.naju.name,summary:'나주 기록 확인 '+i,timestamp:Date.now()+i}]))
    });
  }
  await call('owner','budgetRequests/naju',{test:{year,amount:100000,reason:'검토 요청'}});
  const before=await call('owner','regionalData');
  await login(people.dev,true);
  await click('#national-open');
  const view=p.frameLocator('#national-console');
  const tab=label=>view.getByRole('button',{name:label,exact:true}).click();
  await view.locator('main').waitFor({state:'visible'});
  assert.match(await view.locator('h1').innerText(),/개발자.*조회 전용/);
  assert.deepEqual(await view.locator('#scope option').allTextContents(),['전국','동탄','나주','여의도']);
  for(const [label,forbidden] of [['지역·권한 관리',/총회장 권한 이관/],['예산 관리',/추가 배정|예산 이동|총예산 설정/],
    ['정산 규정',/기본값 복원|구간과 비율 설정/],['예산 요청',/배정 검토|반려/]]){
    await tab(label);
    assert.equal(await view.getByRole('button',{name:forbidden}).count(),0);
  }
  await view.getByText('검토 대기').first().waitFor();
  await view.locator('#scope').selectOption('naju');
  await tab('지역 상세');
  const details=view.locator('#output');
  assert.match(await details.innerText(),/나주테스트/);
  assert.deepEqual(await details.locator('td[data-label="총비용"], td[data-label="회사 지원금"], td[data-label="자부담"]').allTextContents(),
    expanded?['150,000원','85,000원','65,000원']:['80,000원','60,000원','20,000원']);
  assert.equal(await details.evaluate(el=>[...el.querySelectorAll('section')].some(s=>s.scrollWidth>s.clientWidth)),false);
  if(!expanded){
    await tab('요청사항 보기');await view.getByText('나주 요청 확인',{exact:false}).waitFor();
    await tab('작업 로그 보기');await view.getByText('나주 기록 확인 30',{exact:false}).waitFor();
    await tab('이전 내역 더 보기');await view.getByText('나주 기록 확인 0',{exact:false}).waitFor();
  }
  await view.locator('#report').click();
  assert.match(await view.locator('dialog').innerText(),expanded?/지원금 85,000원/:/지원금 60,000원/);
  await tab('취소');
  await tab('여의도');
  assert.match(await details.innerText(),/등록된 클럽이 없습니다/);
  assert.doesNotMatch(await details.innerText(),/나주테스트/);
  assert.deepEqual(await call('owner','regionalData'),before);
  await tab('연간 결산');await tab('여의도 보관 자료 조회');
  assert.equal(await p.locator('#archive-save').count(),0);
  await click('#archive-list');
  await p.getByText('보관한 자료가 없습니다.').waitFor();
  await call('owner','users/'+people.dev.key,{role:'member',isAdmin:false,roleUpdatedAt:Date.now()});
  await p.locator('#national-console').waitFor({state:'detached'});
  await p.locator('.region-dialog').waitFor({state:'detached'});
  await p.locator('#national-open').waitFor({state:'hidden'});
  assert.deepEqual(errors,[]);
  console.log('개발자 전국 조회·변경 버튼 차단·권한 회수 통과, pageerror 0, console.error 0');
 }catch(e){
  console.log((await p.locator('body').innerText()).slice(0,250));
  for (const child of p.frames().slice(1)) console.log('하위 화면',await child.evaluate(()=>[document.readyState,location.pathname,window.ClubRelease,window.AppState?.isLoggedIn,window.ClubRegions?.active,window.ClubRegions?.host?.area,document.querySelector('#club-name-select')?.innerText]).catch(()=>[]));
  throw e
 } finally {await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1});
