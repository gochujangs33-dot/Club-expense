// 개발자 통합 화면. 비교 그래프·전체 표·확대창은 같은 필터와 같은 클럽 객체를 사용한다.
window.ClubOverview=(()=>{
  'use strict';
  const report=window.NationalReport;
  const fields={
    support:['사용액','원'],rate:['소진율','%'],left:['잔여 예산','원'],budget:['배정 예산','원'],
    count:['정산 건수','건'],visits:['총참여자','명'],unique:['실참여자','명']
  };
  const fmt=n=>n.toLocaleString('ko-KR',{maximumFractionDigits:8});
  const won=n=>fmt(n)+'원';
  const key=c=>c.region+'/'+c.id;
  const status=c=>c.left<0?'초과':c.budget===0?'미배정':c.left===0?'소진':'잔액 있음';
  const state={year:null,scope:'',query:'',filter:'전체',sort:'support',asc:false,view:'chart',selected:''};
  const total=(rows,k)=>rows.reduce((s,c)=>s+c[k],0);

  function filtered(clubs,{query,filter,sort,asc}){
    const search=query.trim().toLowerCase();
    return clubs.filter(c=>(filter==='전체'||status(c)===filter)&&c.label.toLowerCase().includes(search))
      .sort((a,b)=>{
        if(sort==='rate'&&Boolean(a.budget)!==Boolean(b.budget))return a.budget?-1:1;
        const order=sort==='label'?a.label.localeCompare(b.label,'ko'):a[sort]-b[sort];
        return order*(asc?1:-1)||a.label.localeCompare(b.label,'ko')
      });
  }
  function summary(rows){
    const budget=total(rows,'budget'),support=total(rows,'support');
    return {budget,support,left:budget-support,rate:report.usage(support,budget),
      count:total(rows,'count'),visits:total(rows,'visits'),unique:report.participants(rows).size}
  }
  function byMonth(entries){
    return report.monthBuckets(entries).map(items=>({
      amount:items.reduce((sum,e)=>sum+Number(e.finalSupportAmount??0),0),count:items.length
    }))
  }
  function mount({output,areas,scope,year,expand,history,node,btn,table,usageLabel,icon}){
    if(state.year!==year||state.scope!==scope){
      Object.assign(state,{year,scope,query:'',filter:'전체',selected:''})
    }
    const clubs=areas.flatMap(a=>a.rows);
    const groups=new Map(areas.flatMap(a=>a.groups.map(g=>[a.id+'/'+g.id,g])));
    const regionNames=new Map(areas.map(a=>[a.id,a.name]));
    const text=(cls,label)=>node('span',label,cls);
    const div=cls=>node('div',null,cls);
    const page=div('club-workspace'),top=div('club-totals'),pane=node('section',null,'club-list');
    const master=div('club-master'),rail=node('aside',null,'club-profile');
    rail.setAttribute('aria-label','선택한 클럽 상세');
    const head=div('club-toolbar'),title=node('h2','클럽 비교'),match=text('club-matches');
    const search=node('input'),condition=node('select'),switcher=div('club-switch');
    search.type='search';search.placeholder='클럽·지역 검색';search.setAttribute('aria-label','클럽명 검색');
    search.value=state.query;
    condition.setAttribute('aria-label','예산 상태');
    for(const item of ['전체','잔액 있음','소진','초과','미배정'])condition.add(new Option(item==='전체'?'모든 예산 상태':item,item));
    condition.value=state.filter;
    const chart=btn('비교 차트',()=>setView('chart')),sheet=btn('전체 표',()=>setView('table'));
    chart.prepend(icon('analysis'));sheet.prepend(icon('details'));switcher.append(chart,sheet);
    head.append(title,match,search,condition,switcher);pane.append(head);
    const controls=div('club-controls'),metrics=div('club-metrics'),host=div('club-results');
    const sort=btn('',()=>{state.asc=!state.asc;paint()});
    const zoom=btn('확대',()=>expand(plot));zoom.prepend(icon('expand'));
    const choices={},metricSelect=node('select');
    metricSelect.setAttribute('aria-label','비교 지표');
    metricSelect.onchange=()=>orderBy(metricSelect.value);
    for(const [field,[label]] of Object.entries(fields)){
      const choice=btn(label,()=>orderBy(field));
      choices[field]=choice;metrics.append(choice);
      metricSelect.add(new Option(label,field))
    }
    controls.append(metrics,metricSelect,sort,zoom);pane.append(controls,host);
    master.append(pane,rail);page.append(top,master);output.append(page);
    let rows=[],plot,buttons=[];
    function setView(view){
      state.view=view;
      if(view==='chart'&&state.sort==='label'){state.sort='support';state.asc=false}
      paint()
    }
    function orderBy(field){
      state.asc=field===state.sort?!state.asc:field==='label';
      state.sort=field;paint()
    }
    function renderTotals(){
      const stats=summary(rows),hero=div('club-hero');
      const meter=div('club-meter'),ratio=node('b',stats.rate==null?'–':fmt(stats.rate)+'%');
      meter.style.setProperty('--used',Math.max(0,Math.min(100,stats.rate||0))+'%');
      meter.append(ratio,text('','소진율'));
      const info=div('club-budget-info'),amounts=div('club-sums');
      info.append(text('',state.query.trim()||state.filter!=='전체'?'검색 결과 잔여 예산':'잔여 예산'),node('strong',won(stats.left)));
      for(const [label,n] of [['배정',stats.budget],['사용',stats.support]]){
        const pair=div('');pair.append(text('',label),node('b',won(n)));amounts.append(pair)
      }
      hero.append(meter,info,amounts);top.replaceChildren(hero);
      for(const field of ['count','visits','unique']){
        const [label,unit]=fields[field],tile=div('club-tile '+field),symbol=text('indicator-icon');
        symbol.append(icon(field));
        const lines=div(''),value=node('strong',fmt(stats[field]));
        value.append(text('',unit));lines.append(text('',label),value);
        tile.append(symbol,lines);top.append(tile);
        if(field==='unique')tile.title='검색 결과 전체에서 사번 중복 제외'
      }
    }
    function renderSheet(){
      const keys=['label','budget','support','left','rate','count','visits','unique'];
      const headers=keys.map(field=>{
        const label=field==='label'?'클럽명':fields[field][0];
        return btn(label+(field===state.sort?state.asc?' ↑':' ↓':''),()=>orderBy(field))
      });
      const t=table(host,headers,rows.map(c=>{
        const link=btn(c.label,()=>history(c));
        link.style.setProperty('--club',c.color);
        return [link,won(c.budget),won(c.support),won(c.left),usageLabel(c.support,c.budget),
          fmt(c.count)+'건',fmt(c.visits)+'명',fmt(c.unique)+'명']
      }));
      t.tHead.rows[0].cells[keys.indexOf(state.sort)].setAttribute('aria-sort',state.asc?'ascending':'descending')
    }
    function select(index,focusProfile=false){
      const current=rows[index];state.selected=key(current);
      buttons.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===index)));
      showProfile(current,index);
      if(focusProfile&&matchMedia('(max-width:980px)').matches){
        rail.tabIndex=-1;rail.focus({preventScroll:true});rail.scrollIntoView({block:'start'})
      }
    }
    function renderRanks(){
      const field=state.sort,[label,unit]=fields[field];
      const showBudget=field==='support'||field==='rate';
      plot=report.clubPlot(rows,field,label,unit);
      if(showBudget)plot.renderComparison=(root,open)=>drawRanks(root,plot,true,i=>open(rows[i]),true);
      buttons=drawRanks(host,plot,showBudget,i=>select(i,true));
      select(Math.max(0,rows.findIndex(c=>key(c)===state.selected)))
    }
    function drawRanks(root,chart,showBudget,pick,large=false){
      const {rows,unit}=chart,values=chart.series[0].values;
      // 초과 지출로 잔액이 음수이면 같은 0원 기준선에서 왼쪽으로 표시한다.
      const min=values.reduce((m,n)=>Math.min(m,n),0);
      const max=values.reduce((m,n)=>Math.max(m,n),0);
      const span=max-min||1;
      const list=node('ol',null,'club-ranks');
      if(showBudget){
        const guide=div('rank-guide');
        guide.append(text('',chart.series[0].name+' 순 '+(state.asc?'↑':'↓')),text('','예산 사용률'),text('','배정 예산'));
        root.append(guide);
        list.classList.add('budget-ranks')
      }else if(min<0)list.style.setProperty('--zero',-100*min/span+'%');
      list.setAttribute('aria-label',chart.title);
      let currentTip;
      const items=rows.map((c,i)=>{
        const line=node('li'),b=btn('',()=>pick(i));
        b.style.setProperty('--club',c.color);
        b.setAttribute('aria-label',c.label);
        const name=text('rank-name');name.append(node('b',c.name),node('small',regionNames.get(c.region)));
        const track=text('rank-track'),fill=text('rank-fill');
        fill.style.animationDelay=Math.min(i,12)*24+'ms';
        track.append(fill);
        const amount=node('strong',null,'rank-value'),description=text('');
        description.hidden=true;
        if(showBudget){
          // 막대 한 칸은 해당 클럽의 배정액 100%다. 초과율은 숫자에 그대로 표시한다.
          fill.style.width=Math.max(0,Math.min(100,c.rate*100))+'%';
          const rate=usageLabel(c.support,c.budget);
          if(!c.budget)rate.textContent='미배정';
          track.append(rate);amount.textContent=won(c.budget);
          description.textContent='예산 사용률 '+rate.textContent+', 배정 예산 '+amount.textContent
        }else{
          fill.style.width=100*Math.abs(values[i])/span+'%';
          if(min<0)fill.style.left=100*(Math.min(0,values[i])-min)/span+'%';
          amount.textContent=fmt(values[i])+unit;
          if(values[i]<0)amount.classList.add('negative');
          description.textContent=chart.series[0].name+' '+amount.textContent
        }
        const tip=text('rank-tip');
        tip.setAttribute('role','tooltip');tip.hidden=true;
        tip.id=(large?'zoom-balance-':'club-balance-')+i;
        tip.append(text('',c.label),node('strong','잔여 예산 '+won(c.left)),text('','사용액 '+won(c.support)));
        description.id=tip.id+'-value';
        b.setAttribute('aria-describedby',description.id+' '+tip.id);
        const showTip=()=>{
          if(currentTip)currentTip.hidden=true;
          currentTip=tip;tip.hidden=false;
          const top=b.getBoundingClientRect().top;
          const edge=large?root.previousElementSibling.getBoundingClientRect().bottom:0;
          tip.classList.toggle('below',top-edge<tip.offsetHeight+6)
        };
        b.onpointerenter=e=>{if(e.pointerType!=='touch')showTip()};
        b.onfocus=()=>{if(b.matches(':focus-visible'))showTip()};
        b.onpointerleave=b.onblur=()=>{tip.hidden=true};
        b.onkeydown=e=>{if(e.key==='Escape'&&!tip.hidden){e.preventDefault();tip.hidden=true}};
        b.append(text('rank-number',String(i+1).padStart(2,'0')),text('rank-dot'),name,track,amount,text('rank-arrow','›'),description,tip);
        line.append(b);list.append(line);
        return b
      });
      root.append(list);
      return items
    }
    function showProfile(c,index){
      const group=groups.get(key(c)),inner=div('profile-body');
      rail.style.setProperty('--club',c.color);
      const head=div('profile-header'),controls=div('profile-arrows');
      for(const [direction,arrow,label] of [[-1,'‹','이전 클럽'],[1,'›','다음 클럽']]){
        const change=btn(arrow,()=>{
          const next=(index+direction+rows.length)%rows.length;select(next);
          rail.querySelector('[aria-label="'+label+'"]').focus({preventScroll:true})
        });
        change.disabled=rows.length===1;change.setAttribute('aria-label',label);controls.append(change)
      }
      const id=div('profile-name');id.append(text('',regionNames.get(c.region)+(group.club.closed?' · 운영 종료':'')),node('h2',c.name));
      head.append(text('rank-dot'),id,controls);
      const usage=div('profile-usage'),track=div('profile-track'),amount=div('profile-amounts');
      usage.append(text('','예산 소진율'),usageLabel(c.support,c.budget));
      const fill=div('');fill.style.width=Math.min(100,Math.max(0,c.rate*100))+'%';track.append(fill);
      for(const [label,v] of [['배정 예산',c.budget],['사용액',c.support],['잔여 예산',c.left]]){
        const row=div('');row.append(text('',label),node('strong',won(v)));amount.append(row)
      }
      const counts=div('profile-counts');
      for(const field of ['count','visits','unique']){
        const [label,unit]=fields[field],col=div('');
        col.append(text('',label),node('b',fmt(c[field])+unit));counts.append(col)
      }
      const historyLink=btn('정산 이력 보기',()=>history(c));historyLink.className='primary';
      inner.append(head,usage,track,amount,counts,monthChart(group.entries,c.prior),historyLink);
      const back=btn('비교 목록으로',()=>{buttons[index].focus();buttons[index].scrollIntoView({block:'center'})});
      back.className='back-to-clubs';inner.append(back);rail.replaceChildren(inner)
    }
    function monthChart(entries,prior){
      const box=div('club-months'),head=div(''),bars=div('month-bars'),readout=text('month-readout');
      const months=byMonth(entries);
      const max=Math.max(...months.map(m=>m.amount));
      const last=months.map(m=>m.count>0).lastIndexOf(true);
      const show=i=>{
        readout.textContent=i<0?'정산 내역 없음':(i+1)+'월 · '+months[i].count+'건 · '+won(months[i].amount);
        Array.from(bars.children).forEach((b,j)=>b.setAttribute('aria-pressed',String(i===j)))
      };
      head.append(node('b','월별 지원금'),readout);
      months.forEach((m,i)=>{
        const bar=btn('',()=>show(i)),slot=text('month-slot'),fill=text('month-fill');
        fill.style.height=(max?100*m.amount/max:0)+'%';
        bar.setAttribute('aria-label',(i+1)+'월 '+m.count+'건 '+won(m.amount));
        bar.onfocus=bar.onmouseenter=()=>show(i);
        slot.append(fill);bar.append(slot,text('',i+1));bars.append(bar)
      });
      show(last);box.append(head,bars);
      if(prior)box.append(node('small','사용액 중 이전 사용액 '+won(prior)+'은 월별 지원금에서 제외됩니다.'));
      return box
    }
    function paint(){
      const grid=state.view==='chart';
      rows=filtered(clubs,state);renderTotals();
      host.replaceChildren();match.textContent=rows.length+'개 클럽';
      chart.setAttribute('aria-pressed',String(grid));sheet.setAttribute('aria-pressed',String(!grid));
      master.classList.toggle('one-pane',!grid||!rows.length);
      rail.hidden=!grid||!rows.length;controls.hidden=!grid||!rows.length;
      if(rail.hidden)rail.replaceChildren();
      if(!rows.length){
        const empty=div('club-empty');
        empty.append(node('h3',clubs.length?'조건에 맞는 클럽이 없습니다.':'등록된 클럽이 없습니다.'));
        if(clubs.length)empty.append(btn('검색 조건 초기화',()=>{search.value=state.query='';condition.value=state.filter='전체';paint();search.focus()}));
        host.append(empty);return
      }
      if(!grid){renderSheet();return}
      metricSelect.value=state.sort;
      for(const [k,b] of Object.entries(choices))b.setAttribute('aria-pressed',String(k===state.sort));
      sort.textContent=state.asc?'낮은 순 ↑':'높은 순 ↓';
      zoom.setAttribute('aria-label','클럽별 '+fields[state.sort][0]+' 확대');
      renderRanks()
    }
    search.oninput=()=>{state.query=search.value;paint()};
    condition.onchange=()=>{state.filter=condition.value;paint()};
    paint()
  }
  return {mount,filtered,summary,byMonth}
})();
