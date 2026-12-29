'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const state = {save() {}, directoryCountYear:2026, directory:{Demo:{id:'1', count:2, counts:{1:2}}}};
const ctx = vm.createContext({
    parseAmount:Number,
    AppState:state, localStorage:{setItem() {}},
    Date: class extends Date {
        constructor(...args) { super(...(args.length ? args : ['2027-01-01T12:00:00+09:00'])); }
    }
});
ctx.window = ctx;
for (const file of ['calc-locked','club-year-ledger','settlement-history','state-storage','state-clubs']) {
    vm.runInContext(fs.readFileSync(__dirname+'/../js/'+file+'.js','utf8'),ctx);
}
const ledger = ctx.ClubYearLedger;
assert.equal(ledger.currentYear(),2027);
assert.ok(ledger.isPastYearEntry({settlementDate:'2026-12-31'}));
state.resetDirectoryCountsIfNewYear();
assert.equal(state.directory.Demo.counts[1],0);
assert.equal(state.directory.Demo.history[2026],2);
const old = {name:'Demo',budget:900000,usedBudget:500000,priorUsed:10000,prizeUsed:50000,allowOverLimitSupport:true};
state.yearlyClubRegistry = {2026:{demo:old}};
state._baseClubRegistry = {demo:{...old}};
const fresh = state.getClubRegistryForYear(2027).demo;
state.rememberYearUsage([{clubId:'demo',settlementDate:'2027-01-01',finalSupportAmount:35000,prizeCost:5000}]);
assert.equal(state.getClubRegistryForYear(2027).demo.usedBudget,35000);
assert.equal(state.getClubRegistryForYear(2027).demo.prizeUsed,5000);
state.yearlyClubRegistry[2027] = {demo:{name:'Demo',budget:800000,usedBudget:0,prizeUsed:0}};
assert.equal(state.getClubRegistryForYear(2027).demo.budget,800000);
const changes = ledger.collectDeltas(state,[
    {year:2026,clubId:'demo',support:300000,prize:5000},
    {year:2027,clubId:'demo',support:85000,prize:1000},
    {year:2027,clubId:'demo',support:-20000}
]);
assert.equal(changes['clubRegistry/demo/usedBudget'],65000);
assert.equal(changes['clubRegistry/demo/prizeUsed'],1000);
assert.equal(changes['yearlyClubRegistry/2026/demo/usedBudget'],300000);
assert.equal(changes['yearlyClubRegistry/2027/demo/usedBudget'],65000);
assert.equal(old.usedBudget,500000);
assert.equal(fresh.prizeUsed,0);
assert.equal(fresh.usedBudget,0);
assert.equal(fresh.priorUsed,0);
assert.equal(fresh.allowOverLimitSupport,false);
const inspect = require('../tools/check-club-data');
const sample = {clubRegistry:{demo:{name:'Demo',budget:800000,usedBudget:85000}},
    users:{a:{migratedFrom:'E10',email:'demo@mmm.com'},E10:{employeeId:'10',migratedTo:'a'}},
    globalHistory:{one:{clubId:'demo',settlementDate:'2027-01-01',totalCost:150000,finalSupportAmount:85000,totalSelfPay:65000}}};
assert.deepEqual(inspect(sample,2027,[{employeeId:'10',email:'demo@mmm.com'}]).alerts,[]);
sample.clubRegistry.demo.usedBudget++;
const issues = inspect(sample,2027,[{employeeId:'10',email:'other@mmm.com'}]).alerts;
assert.ok(issues.includes('인증 메일·사번 불일치') && issues.includes('연도 누적 불일치 usedBudget'));
console.log('연도 전환, 예산 및 인증 메일 대조 통과');
// 다음 연도에 표시된 승계 금액을 그대로 저장해도 해당 연도 경로에 명시적으로 기록되어야 한다.
(async()=>{
    ctx.ClubRegions={canSetTotal:()=>true};
    ctx.showAlertModal=()=>{throw Error('예산 입력이 거부되었습니다.')};
    state.clubRegistry={demo:{budget:800000}};
    state.yearlyClubTotalBudget={2027:1000000};
    state.clubTotalBudget=1000000;
    state.appendAuditUpdate=()=>{};
    let saved=[],reject=false;
    state.firebaseDb={ref:()=>({update:async values=>{if(reject)throw Error('가상 저장 실패');saved.push({...values})}})};
    ctx._selectedQueryYear='2028';
    assert.equal(await state.saveClubTotalBudget(1000000),true);
    assert.equal(saved.length,1);
    assert.equal(saved[0]['yearlyClubTotalBudget/2028'],1000000);
    assert.equal(saved[0].clubTotalBudget,undefined);
    assert.equal(await state.saveClubTotalBudget(1000000),true);
    assert.equal(saved.length,1);
    ctx._selectedQueryYear='2029';reject=true;
    await assert.rejects(state.saveClubTotalBudget(1000000));
    assert.equal(Object.hasOwn(state.yearlyClubTotalBudget,'2029'),false);
    assert.equal(state.clubTotalBudget,1000000);
    console.log('다음 연도 동일 금액 저장과 저장 실패 복원 통과');
})().catch(e=>{console.error(e);process.exitCode=1});
