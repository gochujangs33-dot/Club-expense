// 지역별 분석 상세. 차트와 표를 동일한 기간·지역 집계에서 만든다.
window.NationalInsights=(()=>{
  const report=window.NationalReport;
  const number=n=>n.toLocaleString('ko-KR',{maximumFractionDigits:8});
  const show=(n,unit)=>n==null?'–':number(n)+unit;
  const won=n=>show(n,'원'),rate=n=>show(n,'%'),people=n=>show(n,'명'),cases=n=>show(n,'건');
  const sum=(rows,k)=>rows.reduce((s,row)=>s+row[k],0);
  const ratio=(x,y)=>y?Math.round(x/y*1000)/10:null;
  const avg=(x,y)=>y?Math.round(x/y):null;
  const change=n=>n==null?'–':(n>0?'+':'')+won(n);
  const metrics={
    count:['정산 건수',cases],visits:['총참여자',people],unique:['실참여자',people],
    average:['인당 평균 지원금',won],perEvent:['건당 지원금',won],
    cost:['총비용',won],paid:['정산 지원금',won],self:['자부담',won],share:['회사 지원 비중',rate],
    limit:['연간 예산',won],prior:['이전 사용액',won],used:['누적 사용액',won],usage:['소진율',rate],left:['잔여 예산',won],
    previous:['전년 동기',won],delta:['전년 대비',change],growth:['증감률',n=>n==null?'–':(n>0?'+':'')+rate(n)],
    event:['행사비',won],facility:['시설·장비비',won],prize:['상품비',won],other:['미분류',won]
  };
  const groups={
    count:['count','perEvent','paid','visits','unique','cost'],
    visits:['visits','count','unique','paid','self'],
    unique:['unique','visits','average','count','paid'],
    average:['average','paid','unique','count','perEvent'],
    budget:['usage','left','limit','prior','paid','used'],
    monthly:['paid','count','perEvent','self','cost','share'],
    trend:['used','paid','left','usage','limit'],
    comparison:['paid','previous','delta','growth'],
    payment:['cost','paid','self','share','count'],
    cost:['cost','event','facility','prize','other']
  };
  const notes={
    visits:'비회원을 포함한 연인원입니다. 여러 행사에 참석하면 참석한 횟수만큼 셉니다.',
    unique:'선택한 지역과 기간 안에서 사번 중복을 제외합니다. 월별·지역별 인원의 합은 전체 실참여자와 다를 수 있습니다.',
    average:'선택한 기간의 정산 지원금을 같은 기간의 실참여자 수로 나눈 뒤 원 단위로 반올림합니다.',
    budget:'연간 배정액을 기준으로 이전 사용액과 선택한 월까지의 정산 지원금을 반영합니다. 전국 총예산에는 미배정액이 포함됩니다.',
    trend:'누적 사용액에는 이전 사용액이 포함됩니다. 잔여 예산은 연간 예산에서 누적 사용액을 뺀 금액입니다.',
    count:'확정된 정산만 집계합니다. 건당 지원금은 정산 지원금을 정산 건수로 나눈 값입니다.',
    payment:'총비용은 회사 정산 지원금과 개인 자부담의 합계입니다.',
    monthly:'확정 정산의 행사일 기준입니다. 건당 지원금은 원 단위로 반올림합니다.',
    cost:'비용 항목별 금액과 총비용의 차이는 미분류로 표시합니다.'
  };
  function aggregate(areas,limit,month,months){
    const index=month-1;
    const facts=areas.map(a=>month?a.periods[index]:a);
    const count=sum(facts,'count'),visits=sum(facts,'visits'),paid=sum(facts,'paid'),self=sum(facts,'self');
    const unique=report.participants(month?facts:areas.flatMap(a=>a.rows)).size;
    const prior=sum(areas.flatMap(a=>a.rows),'prior');
    const used=month?prior+areas.reduce((s,a)=>s+a.monthly.slice(0,month).reduce((n,v)=>n+v,0),0):sum(areas,'support');
    const [event,facility,prize]=[0,1,2].map(k=>facts.reduce((s,a)=>s+a.cost[k],0));
    const cost=paid+self;
    const previous=areas.every(a=>a.previous)?areas.reduce((s,a)=>s+(month?a.previous[index]:a.previous.slice(0,months).reduce((n,v)=>n+v,0)),0):null;
    const delta=previous==null?null:paid-previous;
    return {count,visits,unique,paid,self,average:avg(paid,unique),perEvent:avg(paid,count),share:ratio(paid,cost),
      limit,prior,used,usage:report.usage(used,limit),left:limit-used,cost,event,facility,prize,other:cost-event-facility-prize,
      previous,delta,growth:ratio(delta,previous)};
  }
  function detail(summary,key,areaId='',month=0){
    const areas=summary.areas.filter(a=>(!areaId||a.id===areaId)&&(key!=='comparison'||a.previous));
    const limit=areaId?areas[0].limit:summary.limit;
    const months=summary.months;
    const scoped=(subset,cap,m)=>{
      const v=aggregate(subset,cap,m,months);
      if(key==='comparison'&&!m){
        v.paid=subset.reduce((s,a)=>s+a.monthly.slice(0,months).reduce((n,x)=>n+x,0),0);
        v.delta=v.paid-v.previous;v.growth=ratio(v.delta,v.previous)
      }
      return v
    };
    return {
      total:scoped(areas,limit,month),
      regions:areas.map(a=>({label:a.name,id:a.id,...scoped([a],a.limit,month)})),
      periods:Array.from({length:months},(_,i)=>({label:(i+1)+'월',id:i+1,...scoped(areas,limit,i+1)}))
    }
  }
  function open(body,plot,summary,{node,btn,table,drawPlot,demo,title}){
    const key=plot.key,fields=groups[key],primary=fields[0];
    const areas=summary.areas.filter(a=>!plot.comparison||a.previous);
    const controls=node('div',null,'detail-controls'),cards=node('div',null,'detail-kpis');
    const chart=node('div',null,'detail-graph'),rows=node('div',null,'detail-rows');
    const area=node('select'),period=node('select');
    area.setAttribute('aria-label','상세 지역');period.setAttribute('aria-label','상세 월');
    area.add(new Option(summary.name==='전국'?'전체 지역':summary.name,''));
    if(summary.name==='전국')areas.forEach(a=>area.add(new Option(a.name,a.id)));
    period.add(new Option('전체 기간','0'));
    for(let i=1;i<=summary.months;i++)period.add(new Option(i+'월',String(i)));
    let instance,byMonth=!plot.balances&&(areas.length===1||!plot.horizontal);
    const monthly=btn('월별 내역',()=>{byMonth=true;period.value='0';render()});
    const regional=btn('지역별 내역',()=>{byMonth=false;area.value='';render()});
    area.onchange=()=>{byMonth=true;period.value='0';render()};
    period.onchange=()=>{byMonth=false;area.value='';render()};
    const switcher=node('div',null,'detail-switch');switcher.append(monthly,regional);
    controls.append(switcher,area,period);
    const note=node('small',plot.comparison?plot.note:notes[key]);
    body.append(controls,cards,chart,note,rows);
    function render(){
      instance?.destroy();chart.replaceChildren();cards.replaceChildren();rows.replaceChildren();
      area.hidden=!byMonth||area.options.length===1;period.hidden=byMonth;
      monthly.setAttribute('aria-pressed',String(byMonth));regional.setAttribute('aria-pressed',String(!byMonth));
      const data=detail(summary,key,area.value,Number(period.value));
      const focus=area.value?area.selectedOptions[0].text:summary.name;
      const subtitle=plot.trend?'월별 누적 사용액':plot.title.replace(/^지역별 /,'');
      title.textContent=(demo?'가상 데이터 · ':'')+summary.year+'년 '+(period.value==='0'?'':period.value+'월 ')+focus+' · '+subtitle;
      const group=byMonth?data.periods:data.regions;
      const display=(row,k)=>metrics[k][1](row[k]);
      for(const k of fields.slice(0,4)){
        const tile=node('div',metrics[k][0]);tile.append(node('strong',display(data.total,k)));cards.append(tile)
      }
      const color=report.regionColors[area.value||areas[0]?.id];
      const series=[{name:metrics[primary][0],values:group.map(row=>row[primary]),
        color:byMonth?(area.value||areas.length===1?color:'#6458E7'):group.map(row=>report.regionColors[row.id])}];
      const chartPlot={title:plot.title,labels:group.map(row=>row.label),horizontal:!byMonth,series,
        unit:primary==='usage'?'%':primary==='count'?'건':['visits','unique'].includes(primary)?'명':'원',pct:primary==='usage'};
      if(plot.comparison&&byMonth){
        series.unshift({name:metrics.previous[0],values:group.map(row=>row.previous),color:'#9CAEC9'});
        chartPlot.comparison=true
      }
      if(plot.balances&&!byMonth)chartPlot.balances=group.map(row=>row.left);
      if(byMonth&&(key==='payment'||key==='cost')){
        const parts=key==='payment'?['paid','self']:['event','facility','prize','other'];
        chartPlot.monthly=true;
        chartPlot.series=parts.filter(k=>k!=='other'||group.some(row=>row.other>0)).map((k,i)=>({
          name:metrics[k][0],values:group.map(row=>row[k]),color:plot.series[0].color[i]||'#78859A'
        }))
      }
      const selectRow=row=>{
        if(byMonth){period.value=String(row.id);period.onchange()}
        else {area.value=row.id;area.onchange()}
      };
      chartPlot.select=index=>selectRow(group[index]);
      if(group.some(row=>row[primary]!=null))instance=drawPlot(chart,chartPlot,true);
      else chart.append(node('p','선택 범위에 표시할 값이 없습니다.'));
      const header=node('div',null,'detail-heading');
      header.append(node('h3',byMonth?'월별 상세':'지역별 상세'),node('small',byMonth?'막대나 월을 누르면 해당 월의 지역별 내역을 봅니다.':'막대나 지역명을 누르면 해당 지역의 월별 내역을 봅니다.'));
      rows.append(header);
      const visible=fields.filter(k=>k!=='other'||group.some(row=>row.other));
      table(rows,[byMonth?'월':'지역',...visible.map(k=>metrics[k][0])],group.map(row=>[
        btn(row.label+' ›',()=>selectRow(row)),...visible.map(k=>display(row,k))]));
      body.closest('dialog').scrollTop=0
    }
    render();return {
      destroy:()=>instance?.destroy(),
      refreshBudget(next){if(key==='budget'){summary=next;render()}}
    }
  }
  return {detail,open};
})();
