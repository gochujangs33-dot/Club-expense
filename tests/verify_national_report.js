'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const context=vm.createContext({console});
context.window=context;
for(const file of ['js/calc-locked.js','national/reports.js','national/analysis.js','national/insights.js','national/clubs.js','national/comparison.js']){
    vm.runInContext(fs.readFileSync(__dirname+'/../'+file,'utf8'),context);
}
const {NationalReport:report}=context;
const calculator=vm.runInContext('SettlementCalculator',context);
const rules=vm.runInContext('DefaultRules',context);
// CALCULATION_SPEC 예시 A~C 및 계산식_명세서의 80,000원 사례
for(const [n,category,amount,corporateAmount,personalAmount,expected] of [
    [6,'EVENT',360000,300000,60000,[12000,72000,300000,60000]],
    [1,'FACILITY',150000,85000,65000,[0,0,85000,65000]],
    [10,'EVENT',800000,800000,null,[20000,200000,800000,0]],
    [1,'EVENT',80000,60000,20000,[20000,20000,60000,20000]]
]){
    const result=calculator.calculate(n,[{category,amount,corporateAmount,personalAmount}],0,rules);
    assert.equal(result._validation.valid,true);
    assert.deepEqual([result.perPersonSelfPay,result.totalSelfPay,result.itemSupportAmount,result.itemSelfPay],expected);
}
const club=(ids,prior,support,nonMemberCount=0)=>({
    ...report.attendance([{attendees:ids.map(employeeId=>({employeeId})),nonMemberCount}]),count:1,prior,support
});
const old=report.attendance([{memberCount:3,nonMemberCount:2},{attendees:{a:{employeeId:'100'},b:{name:'사번 없음'}}}]);
assert.deepEqual([old.visits,old.unique],[7,1]);
const dongtan={id:'dongtan',name:'동탄',limit:500000,paid:360000,support:370000,left:130000,monthly:[300000,60000],
    self:80000,cost:[440000,0,0],count:2,
    rows:[club(['100','101'],10000,310000,2),club(['101'],0,60000)]};
const naju={id:'naju',name:'나주',limit:100000,paid:85000,support:85000,left:15000,monthly:[85000,0],
    self:65000,cost:[0,150000,0],count:1,rows:[club(['100','102'],0,85000)]};
for(const a of [dongtan,naju]){
    a.unique=report.participants(a.rows).size;
    a.visits=a.rows.reduce((n,club)=>n+club.visits,0);
}
const model={year:2026,total:700000};
const all=report.describe(model,[dongtan,naju],2);
assert.deepEqual([all.limit,all.support,all.paid,all.count,all.visits,all.unique],[700000,455000,445000,3,7,3]);
assert.equal(report.describe(model,[dongtan],2).limit,700000);
assert.equal(report.describe(model,[dongtan],2,'dongtan').limit,500000);
const plots=report.series(all);
const values=title=>Array.from(plots.find(p=>p.title===title).series[0].values);
assert.equal(plots.length,10);
assert.ok(plots.every(p=>!p.title.includes('클럽별')));
assert.deepEqual(values('전국 월별 누적 사용액'),[395000,455000]);
assert.deepEqual(values('지역별 총참여자'),[5,2]);
assert.deepEqual(values('지역별 실참여자'),[2,2]);
assert.ok(!plots.some(p=>['지역별 예산 배정','지역별 가입 회원 참여율','지역별 잔여 예산'].includes(p.title)));
assert.deepEqual(values('지역별 인당 평균 지원금'),[180000,42500]);
assert.deepEqual(values('지역별 예산 소진율·잔여 예산'),[74,85]);
assert.deepEqual(Array.from(plots.find(p=>p.balances).balances),[130000,15000]);
assert.deepEqual(values('회사 지원금과 개인 자부담'),[445000,145000]);
assert.deepEqual(values('비용 항목별 비중'),[440000,150000,0]);
assert.ok(report.usage(16899595,16900000)<100);
assert.equal(report.usage(0,0),null);
assert.equal(report.usage(1000,1000),100);
const clubs=context.ClubOverview;
const clubRows=[
    {...club(['100','101'],10000,2850960,2),label:'동탄 Test',budget:2851365,left:405},
    {...club(['101'],0,60000),label:'나주 Test',budget:60000,left:0},
    {...club(['102'],0,500),label:'나주 테니스',budget:400,left:-100},
    {...club([],0,0),label:'동탄 배구',budget:0,left:0}
].map(c=>({...c,rate:c.budget?c.support/c.budget:0}));
const ranked=(filter,query='',sort='rate',asc=false)=>clubs.filtered(clubRows,{query,filter,sort,asc});
assert.equal(ranked('소진')[0].label,'나주 Test');
assert.equal(ranked('미배정')[0].label,'동탄 배구');
assert.equal(ranked('초과')[0].left,-100);
assert.equal(ranked('잔액 있음')[0].left,405);
assert.equal(ranked('전체','','rate',true).at(-1).budget,0);
const found=ranked('전체',' test ','support');
const totals=clubs.summary(found);
assert.deepEqual([totals.budget,totals.support,totals.left,totals.count,totals.visits,totals.unique],[2911365,2910960,405,2,5,2]);
assert.deepEqual(Array.from(report.clubPlot(found,'rate','소진율','%').series[0].values),[99.99,100]);
const months=clubs.byMonth([{settlementDate:'2026-02-01',finalSupportAmount:30000},
    {date:'2026-02-24',finalSupportAmount:55000},{settlementDate:'2026-12-01',finalSupportAmount:60000}]);
assert.deepEqual([months.length,months[0].amount,months[1].amount,months[1].count,months[11].amount],[12,0,85000,2,60000]);
console.log('명세 예시 4건, 지역별 분석 10개, 총참여자·실참여자·잔여 예산·소진율 경계 확인');
const sample=context.RegionalAnalysis.exampleReport('');
assert.deepEqual([sample.limit,sample.support,sample.count,sample.visits,sample.unique],[40000000,31231000,124,1291,238]);
for(const scope of ['',...context.RegionalAnalysis.examples.map(a=>a.id)]){
    const data=context.RegionalAnalysis.exampleReport(scope);
    const charts=report.series(data);
    assert.equal(charts.find(c=>c.trend).series[0].values.at(-1),data.support);
    assert.equal(charts.filter(c=>c.type==='doughnut').length,2);
    const details=context.NationalInsights.detail(data,'count');
    for(const k of ['count','visits','paid','self','cost','event','facility','prize']){
        assert.equal(details.periods.reduce((n,row)=>n+row[k],0),details.total[k],scope+k);
        assert.equal(details.regions.reduce((n,row)=>n+row[k],0),details.total[k],scope+k);
    }
    assert.equal(details.total.unique,data.unique);
    assert.equal(details.periods.at(-1).left,data.limit-data.support);
    for(const row of details.periods){
        const selected=context.NationalInsights.detail(data,'budget','',row.id);
        assert.equal(selected.total.left,row.left);
        assert.equal(selected.total.unique,row.unique);
        assert.equal(selected.total.other,0);
        assert.ok(row.unique<=row.visits);
    }
    for(const area of data.areas){
        assert.equal(area.paid+area.self,area.cost.reduce((n,v)=>n+v,0));
        assert.equal(area.left+area.support,area.limit);
        assert.equal(area.monthly.length,12);
        assert.equal(area.previous.length,12);
    }
}
const stats=report.settlementFacts([{memberCount:2,nonMemberCount:1,attendees:[{employeeId:'1'},{employeeId:'2'}],
    finalSupportAmount:60000,totalSelfPay:20000,expenseItems:[{category:'EVENT',amount:80000}]}]);
assert.deepEqual([stats.count,stats.visits,stats.unique,stats.paid,stats.self,...stats.cost],[1,3,2,60000,20000,80000,0,0]);
const comparison=context.NationalInsights.detail(sample,'comparison');
assert.equal(comparison.total.delta,4246000);
assert.equal(context.NationalInsights.detail(sample,'average','naju').total.average,123269);
console.log('상세 탭 월별·지역별 교차 집계, 실참여자 및 전년 증감액 대조 통과');
const yc=context.YearComparison;
assert.equal(yc.delta(13200000,12500000,'limit'),'−700,000원 (−5.3%)');
assert.equal(yc.delta(null,12500000,'limit'),'자료 없음');
assert.equal(yc.delta(0,5,'unique'),'+5명 (신규)');
assert.equal(yc.metric(clubRows,'unique'),3);
assert.equal(yc.metric([clubRows[0],null],'visits'),null);
for(const y of [2024,2025,2026]){
  const areas=context.RegionalAnalysis.examples.map(a=>yc.sample(a,y));
  for(const a of areas){
    assert.equal(yc.metric(a.periods,'unique'),a.unique);
    assert.equal(yc.metric(a.periods,'visits'),a.visits);
    assert.ok(a.limit>=a.support);
  }
  if(y===2025)assert.deepEqual(['limit','support','visits','unique'].map(k=>yc.metric(areas,k)),[36900000,26985000,1216,220]);
}
console.log('연도별 비교 증감, 결측, 신규 배정, 중복 제외 및 예시 월별 합계 확인');
