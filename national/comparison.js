// 선택한 두 연도의 비교와 결산 확인 전용. 시연 자료는 DB 및 보고서에 전달하지 않는다.
window.YearComparison=(()=>{
  'use strict';
  const report=window.NationalReport;
  const n=x=>x.toLocaleString('ko-KR');
  const money=x=>x==null?'–':n(x)+'원';
  const label=(x,k)=>x==null?'–':n(x)+(['visits','unique'].includes(k)?'명':'원');
  const names={limit:'배정 예산',support:'사용 예산',visits:'총참여자',unique:'실참여자'};
  const union=items=>new Set(items.flatMap(r=>[...r.people]));
  const sum=(list,key)=>list.reduce((s,x)=>s+x[key],0);
  const muted=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
  const color=id=>report.regionColors[id]||'#5349ca';
  function facts(entries){
    const periods=report.monthBuckets(entries).map(report.attendance);
    return {periods,...report.settlementFacts(entries)}
  }
  function metric(rows,key){
    if(!rows.length||rows.some(row=>row?.[key]==null))return null;
    return key==='unique'?union(rows).size:sum(rows,key)
  }
  function delta(before,after,key){
    if(before==null||after==null)return '자료 없음';
    const d=after-before;
    if(!d)return '변동 없음';
    const rate=before?Math.abs(d)*100/before:null;
    const sign=d>0?'+':'−';
    const pct=rate==null?'신규':sign+(rate<0.05?'0.1% 미만':n(Math.round(rate*10)/10)+'%');
    return sign+label(Math.abs(d),key)+' ('+pct+')'
  }
  function sample(a,year){
    if(year===2026)return {...a,people:union(a.rows)};
    const data={
      dongtan:[[14400000,518,87],[15500000,540,92]],
      naju:[[11600000,342,64],[13200000,421,82]],
      yeouido:[[7500000,234,50],[8200000,255,46]]
    }[a.id][year-2024];
    const [limit,visits,unique]=data;
    const monthly=year===2025?a.previous:a.previous.map((v,i)=>Math.round(v*(i%2?.93:.83)));
    const support=monthly.reduce((s,x)=>s+x,0);
    const ids=Array.from({length:unique},(_,i)=>a.id+'-demo-'+i);
    let last=0,offset=0;
    const periods=monthly.map(amount=>{
      const count=Math.round((last+amount)*visits/support)-Math.round(last*visits/support);
      last+=amount;
      const size=Math.min(unique,Math.round(count*.76));
      const people=new Set(Array.from({length:size},(_,i)=>ids[(offset+i)%unique]));
      offset+=size;
      return {people,unique:size,visits:count}
    });
    const people=union(periods);
    return {limit,support,visits,unique:people.size,people,periods}
  }
  async function pair(a,baseYear,get){
    const read=async key=>(await parent.ClubRegions.ref(a.id,key).once('value')).val();
    let [limit,registry]=await Promise.all([read('yearlyClubTotalBudget/'+baseYear),read('yearlyClubRegistry/'+baseYear)]);
    const old=a.otherYears[baseYear]||facts([]);
    const closing=(!registry||limit==null)&&baseYear>=2026?
      await get('archiveIndex/'+a.id+'/'+baseYear+'/!auto-'+baseYear+'-year'):null;
    // 연도별 예산을 따로 저장하기 전의 자료도 두 연도의 순서를 바꿨을 때 동일해야 한다.
    if(!closing&&(baseYear===new Date().getFullYear()||baseYear===2026)){
      limit??=await read('clubTotalBudget');
      registry??=await read('clubRegistry')
    }
    const prior=registry?Object.values(registry).reduce((s,c)=>s+Number(c.priorUsed||0),0):closing?.prior||0;
    const allocated=limit??closing?.total??null;
    const before=allocated!=null||registry||old.count?{...old,limit:allocated,support:prior+old.paid}:null;
    const after=a.hasBudget||a.count||a.support?{...a,limit:a.hasBudget?a.limit:null,people:union(a.rows)}:null;
    return {id:a.id,name:a.name,before,after}
  }
  function change(node,before,after,key){
    const cls=before==null||after==null||before===after?'flat':before<after?'up':'down';
    return node('span',delta(before,after,key),'yc-delta '+cls)
  }
  function card(node,parent,title){
    const box=node('section',null,'yc-card'),head=node('div',null,'yc-head');
    head.append(node('h2',title));box.append(head);parent.append(box);
    return {box,head}
  }
  function region(node,r){
    const item=node('span',r.name,'yc-region');item.style.setProperty('--region',color(r.id));return item
  }
  function tabs(node,btn,head,keys,paint){
    const group=node('div',null,'yc-tabs');
    const choose=k=>{
      [...group.children].forEach((b,i)=>b.setAttribute('aria-pressed',String(keys[i]===k)));
      paint(k)
    };
    keys.forEach(k=>group.append(btn(names[k],()=>choose(k))));
    head.append(group);choose(keys[0])
  }
  async function compare({output,areas,year,baseYear,scope,demo,charts,get,select,example,node,btn,table}){
    const page=node('div',null,'year-view');output.append(page);
    page.textContent='연도별 정산 자료를 확인하고 있습니다.';
    let rows;
    try{
      rows=demo?window.RegionalAnalysis.examples.map(a=>({id:a.id,name:a.name,before:sample(a,baseYear),after:sample(a,year)})):
        await Promise.all(areas.filter(a=>!scope||a.id===scope).map(a=>pair(a,baseYear,get)))
    }catch(e){page.textContent='선택한 연도의 자료를 확인할 수 없습니다. 새로고침해 주세요.';return}
    if(!page.isConnected)return;
    page.replaceChildren();
    if(scope)rows=rows.filter(r=>r.id===scope);
    const active=rows.filter(r=>r.after||r.before);
    const areaName=scope?rows[0]?.name:'전국';
    const intro=node('div',null,'yc-head yc-title');
    intro.append(node('h2',areaName+' · '+baseYear+'년 대비 '+year+'년'));
    if(scope)intro.append(btn('전국 비교',()=>select('')));
    const missing=[!rows.some(r=>r.before)&&baseYear,!rows.some(r=>r.after)&&year].filter(Boolean);
    if(!demo&&missing.length){
      intro.append(node('span',missing.join('년·')+'년 자료가 없습니다.','yc-blank'),btn('가상 데이터로 비교',()=>example()))
    }
    page.append(intro);
    const group=node('div',null,'yc-summary');
    for(const key of Object.keys(names)){
      const old=metric(active.map(r=>r.before),key),now=metric(active.map(r=>r.after),key);
      const cell=node('div');cell.append(node('span',names[key]),node('strong',label(now,key)),change(node,old,now,key));
      group.append(cell)
    }
    page.append(group);
    const grid=node('div',null,'yc-grid');page.append(grid);
    const budget=card(node,grid,'지역별 예산 비교'),bars=node('div',null,'yc-bars');budget.box.append(bars);
    tabs(node,btn,budget.head,['limit','support'],key=>{
      bars.replaceChildren();
      const max=Math.max(1,...rows.flatMap(r=>[r.before?.[key]||0,r.after?.[key]||0]));
      for(const r of rows){
        const row=node('div',null,'yc-item'),header=node('div',null,'yc-head');
        const area=region(node,r);
        if(scope)header.append(area);
        else{
          const pick=btn('',()=>select(r.id));pick.className='yc-pick';pick.append(area,node('span','›'));header.append(pick)
        }
        header.append(change(node,r.before?.[key],r.after?.[key],key));row.append(header);
        for(const side of ['before','after']){
          const val=r[side]?.[key],line=node('div',null,'yc-line '+side),track=node('div'),fill=node('i');
          fill.style.width=100*(val||0)/max+'%';
          if(side==='after')fill.style.backgroundColor=color(r.id);
          track.append(fill);
          line.append(node('span',(side==='before'?baseYear:year)+'년'),track,node('b',money(val)));
          row.append(line)
        }
        bars.append(row)
      }
    });
    const trend=card(node,grid,'월별 참여 추세');
    const mode=node('select'),line=node('div',null,'yc-head');
    mode.setAttribute('aria-label','참여 추세 비교 기준');
    mode.add(new Option('두 연도 비교','year'));mode.add(new Option(year+'년 지역 비교','regions'));
    const tools=node('div',null,'yc-legend'),box=node('div',null,'yc-plot'),canvas=node('canvas');
    line.append(tools);if(!scope)line.append(mode);
    box.append(canvas);trend.box.append(line,box);
    const note=node('small');trend.box.append(note);
    let chart;
    let participation='unique';
    mode.onchange=()=>plot(participation);
    tabs(node,btn,trend.head,['unique','visits'],plot);
    function plot(key){
      participation=key;
      if(chart){chart.destroy();charts.splice(charts.indexOf(chart),1)}
      tools.replaceChildren();
      const regional=mode.value==='regions';
      const data=(regional?rows:['before','after']).map((side,i)=>{
        const title=regional?side.name:(i?year:baseYear)+'년',ink=regional?color(side.id):i?'#5649d9':'#8799b9';
        const items=regional?[side.after]:active.map(r=>r[side]);
        const points=Array.from({length:12},(_,m)=>{
          if(!demo&&(regional||i?year:baseYear)===new Date().getFullYear()&&m>new Date().getMonth())return null;
          return metric(items.map(d=>d?.periods[m]),key)
        });
        const legend=node('span',title+'  '+label(metric(items,key),key));legend.style.setProperty('--series',ink);tools.append(legend);
        return {label:title,data:points,borderColor:ink,backgroundColor:ink,borderDash:regional||i?[]:[6,4],borderWidth:regional||i?3:2,
          pointRadius:i?4:3,pointHoverRadius:6,pointBackgroundColor:'#fff',pointBorderWidth:2,tension:.23}
      });
      note.textContent=key==='unique'?'실참여자는 사번 기준으로 월별·연간 각각 중복을 제외합니다.':'총참여자는 비회원을 포함한 행사별 참석 인원의 합계입니다.';
      canvas.setAttribute('role','img');
      canvas.setAttribute('aria-label',data.map(d=>d.label+' '+names[key]+' '+d.data.map((v,i)=>(i+1)+'월 '+label(v,key)).join(', ')).join('. '));
      chart=new Chart(canvas,{type:'line',data:{labels:Array.from({length:12},(_,i)=>(i+1)+'월'),datasets:data},
        plugins:[{id:'yearValues',afterDatasetsDraw(c){
          if(regional)return;
          const ctx=c.ctx;ctx.save();ctx.textAlign='center';ctx.font='bold 13px "Malgun Gothic", sans-serif';
          const step=c.width<420?3:c.width<580?2:1;
          c.getDatasetMeta(1).data.forEach((p,i)=>{
            const v=c.data.datasets[1].data[i];if(v==null||(i%step&&i!==11))return;
            const other=c.getDatasetMeta(0).data[i],y=!other.skip&&Math.abs(p.y-other.y)<25?Math.min(other.y,p.y)-11:p.y-11;
            ctx.strokeStyle='#fff';ctx.lineWidth=4;ctx.strokeText(n(v),p.x,y);
            ctx.fillStyle='#3428af';ctx.fillText(n(v),p.x,y)
          });ctx.restore()
        }}],
        options:{maintainAspectRatio:false,animation:muted()?false:{duration:580,easing:'easeOutCubic'},layout:{padding:{top:24,right:16}},
          interaction:{mode:'index',intersect:false},scales:{x:{grid:{display:false},ticks:{maxRotation:0}},y:{beginAtZero:true,ticks:{precision:0,maxTicksLimit:6},grid:{color:'#e8edf6'}}},
          plugins:{legend:{display:false},tooltip:{callbacks:{label:c=>c.dataset.label+' '+n(c.raw)+'명'}}}}});
      charts.push(chart)
    }
    const detail=card(node,page,'기준 연도 대비 증감');
    detail.head.append(node('small',baseYear+'년 → '+year+'년'));
    table(detail.box,['지역',...Object.values(names)],rows.map(r=>[region(node,r),...Object.keys(names).map(key=>{
      const cell=node('div',null,'yc-pair'),a=r.before?.[key],b=r.after?.[key];
      cell.append(node('span',label(a,key)+' → '),node('b',label(b,key)),change(node,a,b,key));return cell
    })]));
    detail.box.append(node('small','배정 예산은 지역 배정액의 합계이며 사용 예산에는 이전 사용액이 포함됩니다. 연도별 등록 자료를 비교하며, 한쪽 자료가 없으면 증감은 표시하지 않습니다.'))
  }

  async function reports({output,areas,year,get,node,table,usageLabel}){
    const page=node('div',null,'year-view');output.append(page);
    const live=card(node,page,year+'년 지역별 결산');
    live.head.append(node('span','현재 집계','yc-live'));
    table(live.box,['지역','배정 예산','사용 예산','잔여 예산','소진율','정산 건수','총참여자','실참여자'],
      areas.map(a=>[region(node,a),money(a.limit),money(a.support),money(a.left),usageLabel(a.support,a.limit),
        n(a.count)+'건',n(a.visits)+'명',n(a.unique)+'명']));
    const archive=card(node,page,'월말·연말 보관 기록');
    archive.head.append(node('small','한국 시간 기준 · 월말 누적 / 연말 확정 시점'));
    archive.box.append(node('p','매월 1일 00시 05분에 직전 월까지의 누적 자료를 보관합니다. 1월에는 직전 연도의 연말본도 만듭니다. 예약 PC가 꺼져 있으면 다음 로그인 때 누락된 기간을 확인합니다.'));
    const holder=node('div',null,'yc-log');
    archive.box.append(holder);holder.textContent='보관 기록 확인 중…';
    try{
      const records=(await Promise.all(areas.map(async a=>{
        const index=await get('archiveIndex/'+a.id+'/'+year)||{};
        return Promise.all(Object.entries(index).map(async([id,meta])=>{
          if(meta.by==='auto'&&id.startsWith('!auto-')){
            const kind=id.endsWith('-year')?'연말':Number(id.slice(-2))+'월 말';
            return {a,kind,...meta}
          }
          const m=await get('yearlyArchives/'+a.id+'/'+year+'/'+id+'/manifest');
          if(!m?.summary||m.digest!==meta.digest)throw Error('보관본 대조 실패');
          return {a,kind:'수동',at:m.at,total:m.total,support:m.summary.prior+m.summary.support,
            count:m.summary.count,unique:Object.keys(m.summary.people||{}).length}
        }))
      }))).flat().sort((a,b)=>b.at-a.at);
      holder.replaceChildren();
      if(!records.length){
        holder.append(node('p','선택한 연도에 저장된 보관본이 없습니다.','yc-empty'));return
      }
      table(holder,['지역','구분','보관 일시','배정 예산','사용 예산','잔여 예산','정산 건수','실참여자'],
        records.map(m=>[region(node,m.a),m.kind,new Date(m.at).toLocaleString('ko-KR',{timeZone:'Asia/Seoul',hour12:false}),
          money(m.total),money(m.support),money(m.total-m.support),n(m.count)+'건',n(m.unique)+'명']))
    }catch(e){holder.textContent='보관 기록을 확인할 수 없습니다. 새로고침해 주세요.'}
  }
  return {compare,reports,facts,delta,metric,sample}
})();
