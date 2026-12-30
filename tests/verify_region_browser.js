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
 p.on('dialog',async d=>{
  if(d.type()==='confirm'&&/총회장 권한을 즉시 이관/.test(d.message()))await d.accept();
  else await d.dismiss()
 });
 await p.route('https://**',route=>route.abort());
 const click=s=>p.locator(s).first().click();
 const login=async (user,check=false)=>{
  await p.goto(url);
  if(check){
   await click('[data-goto=new]');
   await p.locator('#na-new-region option[value="dongtan"]').waitFor({state:'attached'});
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
    assert.deepEqual(await portal.locator('#menu button').allTextContents(),['전국 현황·예산','지역별 분석','연도별 비교','지역·권한 관리','정산 규정','연간 결산','총회장 로그']);
    assert.equal(await portal.locator('#output canvas').count(),0);
    assert.equal(await portal.locator('.area-summary tfoot td[data-label="실참여자"]').innerText(),'1명');
    await portal.getByRole('button',{name:'나주',exact:true}).click();
    assert.equal(await portal.locator('#scope').inputValue(),'naju');
    assert.equal(await portal.locator('.indicator').count(),4);
    assert.equal(await portal.locator('.compare-switch').count(),0);
    assert.doesNotMatch(await portal.locator('#output').innerText(),/클럽별|골프클럽|테니스/);
    await portal.getByRole('button',{name:'지역별 인당 평균 지원금 확대'}).click();
    assert.match(await portal.locator('#detail-body').innerText(),/85,000원/);
    await portal.locator('#close-chart').click();
    await portal.locator('#scope').selectOption('');
    await portal.getByRole('button',{name:'지역·권한 관리'}).click();
    await portal.getByRole('cell',{name:people.chair.name}).waitFor();
    await portal.getByRole('cell',{name:people.admin.name}).waitFor();
    await portal.getByRole('button',{name:'정산 규정'}).click();
    await portal.getByRole('button',{name:'구간과 비율 설정'}).click();
    await portal.locator('input[name=limit1]').fill('30500');
    await portal.locator('#editor [type=submit]').click();
    await portal.locator('#editor').waitFor({state:'hidden'});
    assert.equal(await call('owner','globalSettings/rules/limit1'),30500);
    assert.ok(await call('owner','national/rulesLog'));
    await portal.getByRole('button',{name:'전국 현황·예산',exact:true}).click();
    const futureYear=new Date().getFullYear()+1;
    const currentBudget=await call('owner','clubTotalBudget');
    const currentNaju=await call('owner','regionalData/naju/clubTotalBudget');
    await portal.locator('#year').selectOption(String(futureYear));
    await portal.locator('.budget-guide h2').filter({hasText:futureYear+'년 예산 관리 안내'}).waitFor();
    await portal.getByRole('button',{name:'총예산 설정'}).click();
    await portal.locator('input[name=amount]').fill('10000000');
    await portal.locator('#editor [type=submit]').click();
    await portal.locator('#editor').waitFor({state:'hidden'});
    await portal.locator('.area-summary tbody tr').filter({hasText:'동탄'}).getByRole('button',{name:'추가 배정'}).click();
    await portal.locator('input[name=amount]').fill('6000000');
    await portal.locator('#editor [type=submit]').click();
    await portal.locator('#editor').waitFor({state:'hidden'});
    await portal.locator('.area-summary tbody tr').filter({hasText:'나주'}).getByRole('button',{name:'추가 배정'}).click();
    await portal.locator('input[name=amount]').fill('2000000');
    await portal.locator('#editor [type=submit]').click();
    await portal.locator('#editor').waitFor({state:'hidden'});
    await portal.locator('.area-summary tbody tr').filter({hasText:'동탄'}).getByRole('button',{name:'예산 이동'}).click();
    await portal.locator('select[name=to]').selectOption('naju');
    await portal.locator('input[name=amount]').fill('1000000');
    assert.match(await portal.locator('.budget-preview').innerText(),/동탄 배정 예산[\s\S]*6,000,000원[\s\S]*5,000,000원/);
    await portal.locator('#editor [type=submit]').click();
    await portal.locator('#editor').waitFor({state:'hidden'});
    assert.equal(await call('owner','national/years/'+futureYear+'/total'),10000000);
    assert.equal(await call('owner','yearlyClubTotalBudget/'+futureYear),5000000);
    assert.equal(await call('owner','regionalData/naju/yearlyClubTotalBudget/'+futureYear),3000000);
    assert.equal(await call('owner','clubTotalBudget'),currentBudget);
    assert.equal(await call('owner','regionalData/naju/clubTotalBudget'),currentNaju);
    const futureAudit=Object.values(await call(people.member.token,'nationalAudit/'+futureYear));
    assert.ok(futureAudit.some(e=>e.summary.includes('동탄 → 나주 1,000,000원')));
    await portal.locator('#reload').click();
    await portal.locator('.area-summary tbody tr').filter({hasText:'동탄'}).locator('td[data-label="배정 예산"]').filter({hasText:'5,000,000원'}).waitFor();
    await portal.locator('#year').selectOption(String(new Date().getFullYear()));
    await portal.getByRole('button',{name:'총예산 설정'}).waitFor();
    console.log('다음 연도 총예산·지역 배정·이동·로그와 올해 예산 보존 통과');
    await portal.getByRole('button',{name:'총예산 설정'}).click();
    await portal.locator('input[name=amount]').fill('100000000');
    await portal.locator('#editor [type=submit]').click();
    await portal.locator('#editor').waitFor({state:'hidden'});
    await portal.getByRole('button',{name:'추가 배정',exact:true}).first().click();
    await portal.locator('input[name=amount]').fill('31000000');
    assert.match(await portal.locator('.budget-preview').innerText(),/미배정 예산을 초과/);
    await portal.locator('#editor [type=submit]').click();
    assert.match(await portal.locator('#error').innerText(),/미배정 예산/);
    assert.equal(await call('owner','clubTotalBudget'),40000000);
    await portal.locator('input[name=amount]').fill('2000000');
    assert.match(await portal.locator('.budget-preview').innerText(),/동탄 배정 예산[\s\S]*40,000,000원[\s\S]*42,000,000원/);
    assert.match(await portal.locator('.budget-preview').innerText(),/미배정 예산[\s\S]*30,000,000원[\s\S]*28,000,000원/);
    await portal.locator('#editor [type=submit]').click();
    await portal.locator('#editor').waitFor({state:'hidden'});
    assert.equal(await call('owner','clubTotalBudget'),42000000);
    await portal.getByRole('button',{name:'예산 이동',exact:true}).first().click();
    await portal.locator('select[name=to]').selectOption('naju');await portal.locator('input[name=amount]').fill('1000000');
    assert.match(await portal.locator('.budget-preview').innerText(),/동탄 배정 예산[\s\S]*42,000,000원[\s\S]*41,000,000원/);
    assert.match(await portal.locator('.budget-preview').innerText(),/나주 배정 예산[\s\S]*30,000,000원[\s\S]*31,000,000원/);
    await portal.locator('#editor [type=submit]').click();await portal.locator('#editor').waitFor({state:'hidden'});
    assert.equal(await call('owner','clubTotalBudget'),41000000);
    assert.equal(await call('owner','regionalData/naju/clubTotalBudget'),31000000);
    const year=new Date().getFullYear();
    assert.equal(await call('owner','national/years/'+year+'/total'),100000000);
    const log=portal.locator('.budget-log tbody tr');
    await log.first().waitFor();
    assert.equal(await log.count(),3);
    assert.match(await log.first().innerText(),/동탄 → 나주 1,000,000원/);
    assert.match(await log.first().innerText(),/동탄 41,000,000원/);
    assert.match(await log.first().innerText(),/나주 31,000,000원/);
    assert.match(await log.nth(1).innerText(),/동탄 추가 배정 2,000,000원/);
    assert.match(await log.last().innerText(),/100,000,000원/);
    await portal.getByRole('button',{name:'총회장 로그'}).click();
    await portal.locator('.chair-log details').first().waitFor();
    assert.equal(await portal.locator('.chair-log details').count(),4);
    await portal.locator('.chair-log summary').first().click();
    assert.match(await portal.locator('.chair-log details[open]').innerText(),/41,000,000원/);
    await portal.getByLabel('변경 유형').selectOption('rules');
    assert.equal(await portal.locator('.chair-log details').count(),1);
    await portal.locator('.chair-log summary').click();
    assert.match(await portal.locator('.chair-log details[open]').innerText(),/30,500원/);
    const devAudit=await call(people.dev.token,'nationalAudit/'+year);
    await call(people.chair.token,'nationalAudit/'+year,null,401);
    const audit=await call(people.member.token,'nationalAudit/'+year);
    assert.deepEqual(devAudit,audit);
    await call(people.dev.token,'nationalAudit/'+year,{[Object.keys(audit)[0]]:null},401);
    assert.ok(Object.values(audit).every(e=>e.by===people.member.uid&&e.actor===people.member.name));
    await call(people.member.token,'nationalAudit/'+year,{[Object.keys(audit)[0]]:null},401);
    await call(people.dev.token,'nationalAudit/'+year,{fake:{by:people.dev.uid}},401);
    await portal.getByRole('button',{name:'전국 현황·예산'}).click();
    await p.setViewportSize({width:1440,height:900});
    await portal.getByLabel('미배정 예산을 지역에 배정').dragTo(portal.locator('.area-summary tbody tr').filter({hasText:'나주'}));
    await portal.locator('#editor').waitFor({state:'visible'});
    assert.match(await portal.locator('#editor h2').innerText(),/나주 추가 배정/);
    await portal.locator('input[name=amount]').fill('500000');
    assert.match(await portal.locator('.budget-preview').innerText(),/나주 배정 예산[\s\S]*31,000,000원[\s\S]*31,500,000원/);
    await portal.locator('#editor [type=submit]').click();
    await portal.locator('#editor').waitFor({state:'hidden'});
    assert.equal(await call('owner','regionalData/naju/clubTotalBudget'),31500000);
    await portal.locator('.area-summary tbody tr').filter({hasText:'나주'}).getByRole('button',{name:'배정액 입력'}).click();
    await portal.locator('input[name=amount]').fill('31750000');
    await portal.locator('#editor [type=submit]').click();
    await portal.locator('#editor').waitFor({state:'hidden'});
    assert.equal(await call('owner','regionalData/naju/clubTotalBudget'),31750000);
    assert.match(await portal.locator('.budget-log tbody tr').first().innerText(),/나주 배정 예산 변경/);
    const logged=Object.values(await call(people.member.token,'nationalAudit/'+year));
    assert.ok(logged.some(e=>e.summary?.includes('나주 추가 배정 500,000원')));
    assert.ok(logged.some(e=>e.summary?.includes('나주 배정 예산 변경')));
    const allocation=logged.find(e=>e.summary?.includes('나주 추가 배정 500,000원'));
    assert.ok(allocation.changes.some(x=>x.label==='나주 배정액'&&x.from==='31,000,000원'&&x.to==='31,500,000원'));
    assert.ok(allocation.changes.some(x=>x.label==='미배정 예산'&&x.from==='28,000,000원'&&x.to==='27,500,000원'));
    const transfer=logged.find(e=>e.summary?.includes('동탄 → 나주 1,000,000원'));
    assert.ok(transfer.changes.some(x=>x.label==='동탄 배정액'&&x.from==='42,000,000원'&&x.to==='41,000,000원'));
    assert.ok(transfer.changes.some(x=>x.label==='나주 배정액'&&x.from==='30,000,000원'&&x.to==='31,000,000원'));
    // 사용액이 클럽 배정액보다 큰 경우에도 화면과 입력창의 이동 가능액은 저장 검증과 같아야 한다.
    await call('owner','globalHistory',{'budget-boundary':{id:'budget-boundary',clubId:'same',clubName:'골프클럽',
      settlementDate:year+'-10-01',finalSupportAmount:38000000,totalCost:38000000,memberCount:1,attendees:[{employeeId:'87652'}]}});
    await portal.locator('#reload').click();
    const dongtanRow=portal.locator('.area-summary tbody tr').filter({hasText:'동탄'});
    await dongtanRow.locator('td[data-label="이동 가능액"]').filter({hasText:'3,000,000원'}).waitFor();
    assert.equal(await portal.locator('.area-summary tfoot td[data-label="이동 가능액"]').innerText(),'29,250,000원');
    await dongtanRow.getByRole('button',{name:'예산 이동'}).click();
    assert.match(await portal.locator('#editor').innerText(),/이동 가능액 3,000,000원/);
    await portal.locator('input[name=amount]').fill('4000000');
    assert.match(await portal.locator('.budget-preview').innerText(),/이동 가능액을 초과/);
    await portal.locator('#editor [type=submit]').click();
    assert.match(await portal.locator('#error').innerText(),/이동 가능액/);
    assert.equal(await call('owner','clubTotalBudget'),41000000);
    await portal.locator('#cancel').click();
    await call('owner','globalHistory',{'budget-boundary':null});
    await portal.locator('#reload').click();
    await dongtanRow.locator('td[data-label="이동 가능액"]').filter({hasText:'35,000,000원'}).waitFor();
    console.log('사용액이 클럽 배정액보다 큰 경우 이동 가능액과 입력 제한 검증 통과');
    console.log('전사 총예산, 지역 추가 배정 및 지역 간 이동 검증 통과');
    await portal.locator('#report').click();
    assert.equal(await portal.locator('#editor option[value=clubs]').count(),0);
    const event=p.waitForEvent('download');
    await portal.locator('#editor [type=submit]').click();
    const dl=await event;
    console.log('전사 보고서',dl.suggestedFilename());
    assert.equal(await dl.failure(),null);
    await dl.saveAs('tmp/region-verification/test-live-report.pptx');
    const ppt=await require('../lib/jszip.min.js').loadAsync(require('node:fs').readFileSync('tmp/region-verification/test-live-report.pptx'));
    const xml=(await Promise.all(ppt.file(/^ppt\/slides\/slide\d+\.xml$/).map(f=>f.async('string')))).join('');
    assert.match(xml,/지역별 총참여자/);
    assert.match(xml,/지역별 실참여자/);
    assert.match(xml,/지역별 예산 소진율·잔여 예산/);
    assert.doesNotMatch(xml,/지역별 예산 배정|가입 회원 참여율/);
    assert.doesNotMatch(xml,/클럽별|골프클럽|테니스|undefined|NaN/);
    await call(people.chair.token,'budgetRequests/dongtan',{test:{year,by:people.chair.key,amount:100000}},401);
    await call(people.member.token,'budgetRequests/dongtan/test',{result:{amount:100000}},401);
    assert.equal(await portal.getByText(/예산 요청/).count(),0);
    await portal.getByRole('button',{name:'지역·권한 관리'}).click();
    await portal.getByRole('button',{name:'총회장 권한 이관'}).click();
    await portal.locator('#editor select').selectOption(people.chair.uid);
    await portal.locator('#editor [type=submit]').click();
    await p.locator('#national-console').waitFor({state:'detached'});
    await call(people.member.token,'nationalAudit/'+year,null,401);
    const inherited=Object.values(await call(people.chair.token,'nationalAudit/'+year));
    assert.equal(inherited.length,7);
    assert.equal(inherited.filter(e=>e.kind==='transfer'&&e.by===people.member.uid).length,1);
    console.log('총회장 로그 개발자 읽기 전용, 이관, 전임자 접근 차단 통과');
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
  const originalAudit=await call('owner','nationalAudit');
  const before=await call('owner','regionalData');
  await login(people.dev,true);
  await click('#national-open');
  const view=p.frameLocator('#national-console');
  const tab=label=>view.getByRole('button',{name:label,exact:true}).click();
  await view.locator('main').waitFor({state:'visible'});
  assert.equal(await view.getByRole('button',{name:'총회장 로그'}).count(),1);
  assert.match(await view.locator('h1').innerText(),/개발자.*지역 및 정산 규정 관리/);
  assert.equal(await view.locator('#scope').isVisible(),true);
  assert.equal(await view.locator('#scope').inputValue(),'');
  assert.equal(await view.locator('.area-summary .preparing').count(),expanded?0:2);
  assert.equal(await view.locator('.national-metrics strong').count(),5);
  assert.equal(await view.getByLabel('미배정 예산을 지역에 배정').isDisabled(),true);
  assert.match(await view.locator('.national-metrics').innerText(),/총회장 계정에서 배정/);
  assert.equal(await view.locator('.area-summary tfoot td').last().innerText(),expanded?'1명':'0명');
  assert.equal(await view.getByText(/예산 요청/).count(),0);
  await tab('총회장 로그');
  await view.getByText(/개발자는 조회만 가능합니다/).waitFor();
  if(expanded){
    await view.locator('.chair-log details').nth(4).waitFor();
    await view.getByLabel('변경 유형').selectOption('budget');
    assert.equal(await view.locator('.chair-log details').count(),5);
    await view.locator('.chair-log summary').first().click();
    assert.match(await view.locator('.chair-log details[open]').innerText(),/31,750,000원/);
  }else await view.getByText('이 연도에 기록된 총회장 변경 내역이 없습니다.').waitFor();
  await call('owner','regionMembers/dongtan',{[people.chair.key]:null,[people.admin.key]:null});
  await tab('지역·권한 관리');
  const officeRow=view.locator('#output tbody tr').first();
  await officeRow.waitFor();
  assert.deepEqual((await officeRow.locator('td').allTextContents()).slice(0,4),['동탄','운영 중',people.chair.name,people.admin.name]);
  await call('owner','regionOffices/dongtan',{chair:people.member.key,['admins/'+people.admin.key]:false});
  await tab('지역·권한 관리');
  await officeRow.getByText(people.member.name).waitFor();
  assert.deepEqual((await officeRow.locator('td').allTextContents()).slice(0,4),['동탄','운영 중',people.member.name,'미지정']);
  await call('owner','regionOffices',{dongtan:null});
  await tab('지역별 분석');
  await tab('차트 전체 화면');
  assert.equal(await view.locator('.analysis-grid section').count(),9);
  assert.equal(await view.locator('#actual').getAttribute('aria-pressed'),'true');
  assert.equal(await view.locator('.compare-switch').count(),0);
  await tab('지역별 예산 소진율·잔여 예산 확대');
  assert.deepEqual(await view.locator('#detail-body th').allTextContents(),['지역','소진율','잔여 예산','연간 예산','이전 사용액','정산 지원금','누적 사용액']);
  assert.match(await view.locator('#detail-body tbody tr').first().innerText(),expanded?/41,000,000원/:/40,000,000원/);
  await view.locator('#close-chart').click();
  const actual=await view.locator('#output').innerText();
  const beforeDemo=await call('owner','');
  await tab('가상 데이터');
  assert.equal(await view.locator('#report').isVisible(),false);
  assert.equal(await view.locator('#example-notice').isVisible(),true);
  assert.equal(await view.locator('#year').isVisible(),false);
  assert.equal(await view.locator('.balance-row').count(),3);
  assert.deepEqual(await view.locator('.big-value').allTextContents(),['124건','1,291명','238명','131,223원']);
  await tab('지역별 총참여자 확대');
  assert.equal(await view.locator('#detail-body tbody tr').count(),3);
  await view.locator('#detail-body tbody button').nth(1).click();
  assert.equal(await view.locator('#detail-body tbody tr').count(),12);
  assert.equal(await view.locator('.detail-kpis strong').first().textContent(),'391명');
  await view.locator('#detail-body tbody button').first().click();
  assert.equal(await view.locator('#detail-body tbody tr').count(),3);
  await view.locator('#close-chart').click();
  for(const name of ['지역별 정산 건수','지역별 실참여자','지역별 인당 평균 지원금','지역별 예산 소진율·잔여 예산',
      '지역별 월간 지원금','전국 월별 누적 사용액','회사 지원금과 개인 자부담','비용 항목별 비중']){
    await tab(name+' 확대');
    await tab('월별 내역');
    assert.equal(await view.locator('.detail-rows tbody tr').count(),12);
    assert.doesNotMatch(await view.locator('#detail-body').innerText(),/NaN|undefined|Infinity/);
    await tab('지역별 내역');
    await view.getByLabel('상세 월').selectOption('2');
    assert.equal(await view.locator('.detail-rows tbody tr').count(),3);
    await view.locator('#close-chart').click();
  }
  await tab('전년 비교');
  await tab('전년 동기 대비 지원금 확대');
  assert.match(await view.locator('#chart-detail-title').innerText(),/가상 데이터/);
  assert.equal(await view.locator('#detail-body tbody tr').count(),12);
  await view.locator('#close-chart').click();
  await view.locator('#scope').selectOption('naju');
  assert.equal(await view.locator('.count .big-value').innerText(),'38건');
  await tab('실제 데이터');
  assert.equal(await view.locator('#output').innerText(),actual);
  assert.equal(await view.locator('#report').isVisible(),true);
  assert.deepEqual(await call('owner',''),beforeDemo);
  await tab('가상 데이터');
  await tab('전체 화면 종료');
  await tab('클럽별 현황');
  assert.equal(await view.locator('#data-mode').isVisible(),false);
  assert.equal(await view.locator('#report').isVisible(),true);
  await tab('지역별 분석');
  assert.equal(await view.locator('#output').innerText(),actual);
  await tab('클럽별 현황');
  console.log('가상 자료 모드, 전년 비교·지역 필터, 실제 자료 복원 및 DB 무변경 확인');
  assert.deepEqual(await view.locator('#scope option').allTextContents(),['전체 지역','동탄','나주','여의도']);
  const clubFields=['사용액','소진율','잔여 예산','배정 예산','정산 건수','총참여자','실참여자'];
  assert.deepEqual(await view.locator('.club-metrics button').allTextContents(),clubFields);
  await p.setViewportSize({width:1440,height:900});
  const checkBudget=async root=>{
    const rank=view.locator(root+' .budget-ranks').getByRole('button',{name:'나주 골프클럽',exact:true});
    const rate=100*(expanded?85000:60000)/4500000;
    assert.equal(await rank.locator('.rank-value').innerText(),'4,500,000원');
    assert.equal(await rank.locator('.rank-track .usage').innerText(),expanded?'1.9%':'1.3%');
    assert.ok(Math.abs(await rank.locator('.rank-fill').evaluate(el=>parseFloat(el.style.width))-rate)<0.0001);
    await rank.locator('.rank-track').hover();
    const tip=rank.getByRole('tooltip');
    await tip.waitFor({state:'visible'});
    assert.match(await tip.innerText(),expanded?/잔여 예산 4,415,000원/:/잔여 예산 4,440,000원/);
    await p.mouse.move(1,1);
    await tip.waitFor({state:'hidden'});
  };
  await checkBudget('.club-list');
  for(const name of clubFields.slice(1).concat('사용액')){
    await tab(name);
    assert.equal(await view.locator('.club-ranks').getAttribute('aria-label'),'클럽별 '+name);
    if(name==='소진율')await checkBudget('.club-list');
  }
  await tab('클럽별 사용액 확대');
  assert.match(await view.locator('#detail-body').innerText(),expanded?/85,000원/:/60,000원/);
  await checkBudget('#detail-body');
  await view.locator('#close-chart').click();
  await view.locator('.club-list input').fill('없는클럽검색');
  assert.equal(await view.locator('.club-profile').isVisible(),false);
  await tab('검색 조건 초기화');
  await view.locator('.club-list input').fill('나주 골프');
  assert.equal(await view.locator('.club-ranks li').count(),1);
  assert.match(await view.locator('.club-sums').innerText(),expanded?/85,000원/:/60,000원/);
  await tab('클럽별 사용액 확대');
  assert.equal(await view.locator('#detail-body tbody tr').count(),1);
  await view.locator('#close-chart').click();
  await tab('전체 표');
  assert.equal(await view.locator('.club-list tbody tr').count(),1);
  await tab('비교 차트');
  await p.setViewportSize({width:390,height:844});
  await checkBudget('.club-list');
  await view.getByLabel('비교 지표').selectOption('visits');
  assert.equal(await view.locator('.club-ranks').getAttribute('aria-label'),'클럽별 총참여자');
  await tab('나주 골프클럽');
  assert.match(await view.locator('.profile-header').innerText(),/골프클럽/);
  assert.equal(await view.locator('.month-bars button').count(),12);
  assert.ok(await view.locator('body').evaluate(b=>b.scrollWidth<=b.clientWidth));
  await tab('정산 이력 보기');
  assert.equal(await view.locator('#scope').inputValue(),'naju');
  assert.equal(await view.getByLabel('클럽 선택').inputValue(),'same');
  assert.match(await view.locator('#output').innerText(),expanded?/85,000원/:/60,000원/);
  assert.doesNotMatch(await view.locator('#output table').first().innerText(),/테니스/);
  await view.locator('#report').click();
  assert.equal(await view.locator('#editor option[value=clubs]').count(),1);
  await view.locator('#editor select[name=detail]').selectOption('clubs');
  const clubDownload=p.waitForEvent('download');
  await view.locator('#editor [type=submit]').click();
  const file=await clubDownload;
  assert.equal(await file.failure(),null);
  const archivePpt=await require('../lib/jszip.min.js').loadAsync(require('node:fs').readFileSync(await file.path()));
  const slides=(await Promise.all(archivePpt.file(/^ppt\/slides\/slide\d+\.xml$/).map(f=>f.async('string')))).join('');
  assert.match(slides,/나주 클럽별 집행 내역/);
  assert.match(slides,/골프클럽/);
  assert.doesNotMatch(slides,/NaN|undefined/);
  console.log('지역별 분석 10개, 소진율·잔여 예산 통합 차트, 개발자 클럽 검색·정산 및 PPT 통과');
  await tab('정산 규정');
  const local=await browser.newPage({viewport:{width:1440,height:900}});
  local.on('pageerror',e=>errors.push(e.message));
  local.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
  await local.route('https://**',route=>route.abort());
  await local.goto(url);await local.click('#na-login-email');await local.keyboard.type(people.chair.email);
  await local.click('#na-login-password');await local.keyboard.type(people.chair.password);await local.click('#na-login-submit');
  await local.click('#header-admin-mode-btn');await local.click('#admin-tab-btn');
  if(!expanded){
    // 동탄 회장이 다른 브라우저에서 저장한 금액을 개발자용 비공개 통합 창에 즉시 반영한다.
    const next=String(year+1),nationalBefore=await call('owner','national');
    const localYear=async y=>{
      await local.click('#global-year-picker-btn');
      await local.locator('.year-picker-item-btn[data-year="'+y+'"]').click();
    };
    const saveTotal=async amount=>{
      await local.locator('#club-total-budget-input').fill(String(amount));
      await local.click('#save-club-total-budget-btn');
    };
    const assigned=view.locator('.area-summary tbody tr').filter({hasText:'동탄'}).locator('td[data-label="배정 예산"]');
    await localYear(next);
    await tab('전국 현황·예산');
    await view.locator('#year').selectOption(next);
    await view.locator('.budget-guide h2').filter({hasText:next+'년'}).waitFor();
    assert.equal(await assigned.innerText(),'0원');
    await saveTotal(43210000);
    await assigned.filter({hasText:'43,210,000원'}).waitFor();
    assert.equal(await call('owner','yearlyClubTotalBudget/'+next),43210000);
    assert.equal(await view.locator('.national-metrics strong').first().innerText(),'43,210,000원');
    assert.equal(await view.locator('.area-summary tfoot td[data-label="잔여 예산"]').innerText(),'43,210,000원');
    await tab('지역별 분석');
    await tab('지역별 예산 소진율·잔여 예산 확대');
    await saveTotal(45000000);
    await view.locator('#detail-body').getByText('45,000,000원',{exact:true}).first().waitFor();
    await view.locator('#close-chart').click();
    await tab('전국 현황·예산');
    await view.locator('#year').selectOption(String(year));
    await assigned.filter({hasText:'40,000,000원'}).waitFor();
    await saveTotal(46000000);
    await local.locator('#club-total-budget-status').waitFor({state:'visible'});
    await localYear(year);
    await saveTotal(41000000);
    await assigned.filter({hasText:'41,000,000원'}).waitFor();
    assert.equal(await call('owner','clubTotalBudget'),41000000);
    assert.equal(await call('owner','yearlyClubTotalBudget/'+next),46000000);
    await view.locator('#year').selectOption(next);
    await assigned.filter({hasText:'46,000,000원'}).waitFor();
    assert.deepEqual(await call('owner','national'),nationalBefore);
    assert.deepEqual(await call('owner','nationalAudit'),originalAudit);
    await view.locator('#year').selectOption(String(year));
    await assigned.filter({hasText:'41,000,000원'}).waitFor();
    await tab('정산 규정');
    console.log('비공개 통합 화면 동탄 연도별 예산 실시간 연동·확대창·연도 분리·총회장 로그 보존 통과');
  }
  await tab('구간과 비율 설정');
  await view.locator('input[name=limit1]').fill('61000');
  await view.locator('#editor [type=submit]').click();
  await view.locator('#error').filter({hasText:'구간 순서'}).waitFor();
  assert.notEqual(await call('owner','globalSettings/rules/limit1'),61000);
  await view.locator('input[name=limit1]').fill('31500');
  await view.locator('#editor [type=submit]').click();
  await view.locator('#editor').waitFor({state:'hidden'});
  await local.waitForFunction(()=>document.getElementById('admin-setting-limit1').value==='31,500');
  assert.equal(await call('owner','globalSettings/rules/limit1'),31500);
  await local.locator('#admin-setting-limit1').fill('30000');
  await local.click('#admin-save-rules-btn');
  await local.locator('#confirm-modal-msg').filter({hasText:/저장했습니다/}).waitFor({timeout:5000});
  await view.locator('[data-rule=limit1] dd').filter({hasText:'30,000원'}).waitFor({state:'attached',timeout:5000});
  const settings=await call('owner','globalSettings');
  assert.equal(settings.rules.limit1,30000);
  assert.deepEqual(settings.rules,settings.yearlyRules[year]);
  await view.locator('#year').selectOption(String(year+1));
  await tab('구간과 비율 설정');
  await view.locator('input[name=rate2]').fill('25');
  await view.locator('#editor [type=submit]').click();
  await view.locator('#editor').waitFor({state:'hidden'});
  assert.equal(await call('owner','globalSettings/yearlyRules/'+(year+1)+'/rate2'),0.25);
  assert.deepEqual(await call('owner','globalSettings/rules'),settings.rules);
  assert.equal(await local.locator('#admin-setting-rate2').inputValue(),'20');
  await view.locator('#year').selectOption(String(year));
  await view.locator('[data-rule=rate2] dd').filter({hasText:'20%'}).waitFor({state:'attached'});
  await local.close();
  console.log('기존 운영진·이관·해제, 규정 입력 검증·두 브라우저 실시간 동기화·연도별 분리 통과');
  for(const [label,forbidden] of [['지역·권한 관리',/총회장 권한 이관/],['전국 현황·예산',/추가 배정|예산 이동|총예산 설정|예산 요청/]]){
    await tab(label);
    assert.equal(await view.getByRole('button',{name:forbidden}).count(),0);
  }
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
  assert.match(await view.locator('#editor').innerText(),expanded?/지원금 85,000원/:/지원금 60,000원/);
  await tab('취소');
  await tab('여의도');
  assert.match(await details.innerText(),/등록된 클럽이 없습니다/);
  assert.doesNotMatch(await details.innerText(),/나주테스트/);
  assert.deepEqual(await call('owner','regionalData'),before);
  assert.deepEqual(await call('owner','nationalAudit'),originalAudit);
  await tab('연간 결산');
  assert.equal(await view.getByRole('button',{name:'연간 결산 PPT',exact:true}).count(),1);
  await view.locator('.yc-empty').waitFor();
  assert.match(await view.locator('#output').innerText(),/월말·연말 보관 기록/);
  assert.equal(await view.locator('#output button,#output input').count(),0);
  assert.equal(await p.locator('#archive-save').count(),0);
  const beforeComparison=await call('owner','');
  await tab('연도별 비교');
  await tab('가상 데이터');
  const selectedYears=async()=>[await view.locator('#base-year').inputValue(),await view.locator('#year').inputValue()];
  assert.deepEqual(await selectedYears(),['2025','2026']);
  assert.equal(await view.locator('#report').isVisible(),false);
  assert.deepEqual(await view.locator('.yc-summary strong').allTextContents(),['40,000,000원','31,231,000원','1,291명','238명']);
  assert.match(await view.locator('.yc-bars').innerText(),/−700,000원/);
  await view.locator('#base-year').selectOption('2024');
  assert.deepEqual(await selectedYears(),['2024','2026']);
  assert.equal(await view.locator('.yc-summary .yc-delta').first().innerText(),'+6,500,000원 (+19.4%)');
  assert.match(await view.locator('.yc-plot canvas').getAttribute('aria-label'),/2024년 실참여자.*2026년 실참여자/);
  assert.doesNotMatch(await view.locator('#output').innerText(),/2025년|전년 대비/);
  await tab('두 연도 맞바꾸기');
  assert.deepEqual(await selectedYears(),['2026','2024']);
  assert.equal(await view.locator('.yc-summary .yc-delta').first().innerText(),'−6,500,000원 (−16.3%)');
  await tab('기본 연도');
  assert.deepEqual(await selectedYears(),['2025','2026']);
  await tab('사용 예산');await tab('총참여자');
  assert.match(await view.locator('.yc-plot canvas').getAttribute('aria-label'),/2026년 총참여자/);
  await view.getByLabel('참여 추세 비교 기준').selectOption('regions');
  assert.match(await view.locator('.yc-plot canvas').getAttribute('aria-label'),/동탄 총참여자.*나주 총참여자.*여의도 총참여자/);
  await view.locator('#scope').selectOption('naju');
  assert.equal(await view.locator('.yc-item').count(),1);
  await view.locator('#year').selectOption('2025');
  assert.deepEqual(await selectedYears(),['2026','2025']);
  assert.equal(await view.locator('.yc-summary strong').first().innerText(),'13,200,000원');
  assert.ok(await view.locator('body').evaluate(b=>b.scrollWidth<=b.clientWidth));
  await tab('실제 데이터');
  await view.locator('.yc-summary').waitFor();
  assert.deepEqual(await selectedYears(),[String(year-1),String(year)]);
  assert.equal(await view.locator('#report').isVisible(),true);
  assert.doesNotMatch(await view.locator('#output').innerText(),/13,200,000원/);
  assert.deepEqual(await call('owner',''),beforeComparison);
  await call('owner','',{
    ['yearlyClubTotalBudget/'+(year-2)]:15000000,
    ['yearlyClubRegistry/'+(year-2)]:{same:{name:'골프클럽',budget:15000000,priorUsed:10000}},
    'globalHistory/yearComparison':{id:'yearComparison',clubId:'same',clubName:'골프클럽',settlementDate:(year-2)+'-05-15',
      memberCount:1,attendees:[{employeeId:'11111'}],finalSupportAmount:60000,totalSelfPay:20000}
  });
  await view.locator('#reload').click();
  await view.locator('main').waitFor({state:'visible'});
  await view.locator('#scope').selectOption('dongtan');
  await view.locator('#base-year').selectOption(String(year-2));
  await view.locator('.yc-pair').filter({hasText:'70,000원 →'}).first().waitFor();
  assert.match(await view.locator('.yc-bars').innerText(),/15,000,000원/);
  await tab('두 연도 맞바꾸기');
  await view.locator('main').waitFor({state:'visible'});
  await view.locator('.yc-summary strong').first().waitFor();
  assert.deepEqual(await view.locator('.yc-summary strong').allTextContents(),['15,000,000원','70,000원','1명','1명']);
  await tab('연간 결산');
  await view.locator('.yc-log').waitFor();
  assert.equal(await view.locator('#year').inputValue(),String(year));
  assert.equal(await view.locator('#base-year').isVisible(),false);
  console.log('비연속 연도·기준 및 비교 연도 맞바꾸기·기본값·다른 탭 연도 복원 검증 통과');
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
