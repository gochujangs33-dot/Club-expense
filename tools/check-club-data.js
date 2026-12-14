// 표준 입력의 DB 스냅샷만 읽는다. 개인 식별값은 출력하지 않는다.
'use strict';
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const ctx = vm.createContext({window:{},parseAmount:v=>Number(String(v||0).replace(/,/g,''))});
for (const name of ['calc-locked','settlement-history']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname,'../js',name+'.js'),'utf8'),ctx);
}
function inspect(db, year, verified = []) {
    const entries = ctx.extractValidGlobalHistory(db.globalHistory, db.deletedHistoryIds);
    const current = entries.filter(e=>ctx.getHistoryEntryYear(e)===year);
    const alerts = [];
    const totals = new Map();
    const dates = new Set();
    const clubs = db.yearlyClubRegistry?.[year] || db.clubRegistry || {};
    let bytes = 0;
    for (const e of current) {
        const ids = Object.keys(clubs).filter(id=>ctx.historyMatchesClub(e,id,clubs[id].name));
        if (ids.length !== 1) { alerts.push('클럽 연결 확인'); continue; }
        const id = ids[0];
        const key = id+'/'+ctx.getHistoryEntryYmd(e);
        if (dates.has(key)) alerts.push('클럽·날짜 중복');
        dates.add(key);
        const t = totals.get(id) || {usedBudget:0,prizeUsed:0};
        const support = Number(e.finalSupportAmount);
        if (!Number.isSafeInteger(support) || support + Number(e.totalSelfPay) !== Number(e.totalCost)) alerts.push('정산 합계 확인');
        t.usedBudget += support;
        t.prizeUsed += ctx.getHistoryPrizeCost(e);
        totals.set(id,t);
    }
    for (const [id,club] of Object.entries(clubs)) {
        const t = totals.get(id) || {usedBudget:0,prizeUsed:0};
        for (const field of ['usedBudget','prizeUsed']) {
            if (Number(club[field]||0)!==t[field]) alerts.push('연도 누적 불일치 '+field);
            if (year===new Date().getFullYear() && Number(db.clubRegistry?.[id]?.[field]||0)!==t[field]) alerts.push('공유 누적 불일치 '+field);
        }
        if (club.budget>0 && t.usedBudget+Number(club.priorUsed||0)>club.budget) alerts.push('클럽 예산 초과');
    }
    const expected = new Map(verified.map(row=>[String(row.employeeId),String(row.email).trim().toLowerCase()]));
    if (expected.size!==verified.length) throw Error('대조표에 사번 중복');
    let compared=0;
    for (const [uid,user] of Object.entries(db.users||{})) {
        if (!user.migratedFrom || user.status==='removed') continue;
        const member = db.users[user.migratedFrom];
        if (member?.migratedTo!==uid) alerts.push('회원 연결 불일치');
        const id = String(member?.employeeId || user.employeeId || '');
        if (expected.size) {
            if (!expected.has(id)) alerts.push('대조표 사번 누락');
            else {
                compared++;
                if (expected.get(id)!==String(user.email||'').trim().toLowerCase()) alerts.push('인증 메일·사번 불일치');
            }
        }
    }
    for (const entry of entries) bytes += Buffer.byteLength(JSON.stringify(entry));
    return {year,records:current.length,historyBytes:bytes,compared,alerts};
}
module.exports=inspect;
if (require.main===module) {
    const ref = process.argv[2] ? JSON.parse(fs.readFileSync(process.argv[2],'utf8')) : [];
    const report = inspect(JSON.parse(fs.readFileSync(0,'utf8')),new Date().getFullYear(),ref);
    console.log(JSON.stringify({...report,alerts:report.alerts.reduce((out,key)=>{out[key]=(out[key]||0)+1;return out;},{})}));
    if (report.alerts.length) process.exitCode=2;
}
