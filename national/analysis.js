// 통합 화면 전용 시각화. 표시와 확대는 같은 NationalReport 계열을 사용한다.
window.RegionalAnalysis = (() => {
  'use strict';
  const report = window.NationalReport;
  const fmt = n => n.toLocaleString('ko-KR', { maximumFractionDigits: 8 });
  const won = n => fmt(n) + '원';
  const rate = n => n == null ? '–' : fmt(n) + '%';
  const sum = list => list.reduce((n, x) => n + x, 0);
  const share = (n, total) => total ? (100 * n / total).toFixed(1) + '%' : '–';

  // 2026년 시연용 집계. 실계정, 지역 설정, 정산 초안 및 보고서 저장 경로와 분리한다.
  function example(id, name, limit, monthly, previous, count, visits, unique, self, facility, prize) {
    const paid = sum(monthly);
    const people = new Set(Array.from({length:unique}, (_,i) => id+'-sample-'+i));
    const rows = [{count, visits, people, support:paid, prior:0}];
    // 예시 전용 월별 분할. 누적 반올림의 차액으로 연간 합계를 보존한다.
    const keys=[...people];
    let base=0,offset=0;
    const periods=monthly.map(amount=>{
      const part=n=>Math.round(n*(base+amount)/paid)-Math.round(n*base/paid);
      const attendees=part(visits),num=Math.min(attendees,unique,Math.ceil(attendees*.7));
      const ids=new Set(Array.from({length:num},(_,i)=>keys[(offset+i)%unique]));
      const out={count:part(count),visits:attendees,people:ids,unique:num,paid:amount,self:part(self),
        cost:[amount+part(self)-part(facility)-part(prize),part(facility),part(prize)]};
      base+=amount;offset+=num;return out
    });
    return {id,name,limit,monthly,previous,count,visits,unique,self,paid,rows,periods,support:paid,
      left:limit-paid, cost:[paid+self-facility-prize,facility,prize]};
  }
  const examples = [
    example('dongtan','동탄',18000000,
      [428000,692000,1518000,1236000,1795000,956000,1403000,825000,1214000,1820000,1687000,1326000],
      [355000,571000,1315000,1432000,1275000,908000,1369000,987000,830000,1431000,1242000,1120000],
      57,624,106,2742000,3972000,1235000),
    example('naju','나주',12500000,
      [219000,483000,975000,692000,1295000,797000,544000,1035000,915000,834000,1105000,721000],
      [198000,295000,817000,592000,954000,725000,623000,738000,869000,1024000,758000,715000],
      38,391,78,1825000,2850000,913000),
    example('yeouido','여의도',9500000,
      [163000,216000,429000,611000,487000,623000,738000,261000,573000,926000,1146000,543000],
      [125000,338000,496000,414000,395000,654000,411000,397000,526000,819000,911000,356000],
      29,276,54,1314000,1345000,528000)
  ];
  function exampleReport(scope) {
    return report.describe({year:2026,total:sum(examples.map(a=>a.limit))},
      examples.filter(a=>!scope||a.id===scope),12,scope);
  }
  function el(tag,cls,text) {
    const item=document.createElement(tag);
    if(cls)item.className=cls;
    if(text!=null)item.textContent=text;
    return item;
  }
  const icons={
    overview:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
    analysis:'M3 3v18h18 M8 16v-4 M13 16V6 M18 16V9',
    compare:'M3 20h18 M4 16V9 M9 16V5 M14 16v-5 M19 16V3',
    offices:'M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0 M15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
    policies:'M5 4h14v17l-7-4-7 4z M9 8h6 M9 12h4',
    reports:'M5 2h10l4 4v16H5z M14 2v5h5 M9 17v-3 M12 17v-7 M15 17v-5',
    audit:'M3 12a9 9 0 1 0 3-6.7L3 8 M3 3v5h5 M12 7v5l4 2',
    details:'M3 5h18v14H3z M3 10h18 M9 10v9',
    clubs:'M16 16l5 5 M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0',
    back:'M20 12H4 M11 5l-7 7 7 7',
    reload:'M20 9a8.5 8.5 0 1 0 .1 6 M20 3v6h-6',
    download:'M12 2v13 M7 10l5 5 5-5 M4 16v5h16v-5',
    count:'M5 3h14v18l-3.5-2-3.5 2-3.5-2L5 21z M9 8h6 M9 12h4',
    visits:'M14 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M2.5 20a7.5 6 0 0 1 15 0 M17 4.5a4 4 0 0 1 0 7 M19 14.5a6 6 0 0 1 3 5.5',
    unique:'M14 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M2.5 20a7.5 6 0 0 1 10-5.7 M15 17l2.5 2.5L22 14',
    average:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0 M6 8l3 9 3-9 3 9 3-9 M5 12h14',
    expand:'M14 4h6v6 M20 4l-7 7 M10 20H4v-6 M4 20l7-7'
  };
  function icon(id){
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');
    const path=document.createElementNS(svg.namespaceURI,'path');
    path.setAttribute('d',icons[id]);svg.append(path);return svg;
  }
  function dot(color){
    const marker=el('i','series-dot');marker.style.backgroundColor=color;return marker
  }
  function requestZoom(plot,expand){
    const b=el('button','zoom-plot','상세');
    b.type='button';b.title=plot.title+' 확대';b.setAttribute('aria-label',b.title);
    b.prepend(icon('expand'));b.onclick=()=>expand(plot);
    return b
  }
  function panel(root,cls,title,plot,expand){
    const box=el('section',cls),head=el('div','plot-heading');
    head.append(el('h2','',title));
    if(plot.labels.length)head.append(requestZoom(plot,expand));
    box.append(head);root.append(box);return box
  }
  function metric(root,plot,id,title,n,caption,expand){
    const box=panel(root,'indicator '+id,title,plot,expand);
    const badge=el('span','indicator-icon');badge.append(icon(id));
    box.firstChild.prepend(badge);
    const value=el('strong','big-value',n==null?'–':fmt(n));
    if(n!=null)value.append(el('span','value-unit',plot.unit));
    box.append(value);
    if(plot.labels.length<2)box.append(el('small','',n==null?plot.empty:caption));
    else{
      const line=el('div','mini-values');
      plot.labels.forEach((name,i)=>{
        const item=el('span'),amount=fmt(plot.series[0].values[i]);
        item.append(dot(plot.series[0].color[i]),el('b','',name),el('span','',amount));
        item.title=name+' '+amount+plot.unit;line.append(item)
      });
      box.append(line)
    }
  }
  function budget(root,plot,data,expand){
    const box=panel(root,'budget-usage',data.name+' 예산 현황',plot,expand);
    const usage=report.usage(data.support,data.limit);
    box.dataset.risk=usage==null?'empty':usage>=100?'high':usage>=80?'warning':'normal';
    const group=el('div','budget-body'),ring=el('div','budget-ring');
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('viewBox','0 0 120 120');svg.setAttribute('aria-hidden','true');
    for(const cls of ['track','progress']){
      const arc=document.createElementNS(svg.namespaceURI,'circle');
      for(const [k,v] of Object.entries({cx:60,cy:60,r:52,fill:'none','stroke-width':10,pathLength:100,class:cls}))arc.setAttribute(k,v);
      if(cls==='progress')arc.style.strokeDashoffset=100-Math.min(100,Math.max(0,usage||0));
      svg.append(arc)
    }
    ring.append(svg,el('strong','',rate(usage)),el('span','',usage==null?'예산 미배정':'소진율'));
    const numbers=el('div','budget-numbers');
    numbers.append(el('span','','잔여 예산'),el('strong','',won(data.limit-data.support)));
    for(const [label,amount] of [['총예산',data.limit],['사용액',data.support]]){
      const row=el('div');row.append(el('span','',label),el('b','',won(amount)));numbers.append(row)
    }
    group.append(ring,numbers);box.append(group);
    if(data.areas.length>1||data.areas[0]?.limit!==data.limit){
      const list=el('div','budget-breakdown');
      data.areas.forEach((a,i)=>{
        const row=el('div','balance-row'),track=el('span','balance-track'),fill=el('i');
        const color=plot.series[0].color[i],used=plot.series[0].values[i];
        fill.style.backgroundColor=color;fill.style.width=Math.max(0,Math.min(100,used||0))+'%';
        track.append(fill);
        const usedLabel=el('b','',rate(used));
        if(used!=null)usedLabel.style.color=parent.getUsageRiskColor(used,false);
        row.append(dot(color),el('span','',a.name),track,usedLabel,el('span','','잔여 '+won(a.left)));
        list.append(row)
      });
      box.append(list)
    }
  }
  function composition(root,plot,source,expand,charts,motion){
    const box=panel(root,source?'funding':'expense-mix',plot.title,plot,expand);
    if(!plot.labels.length){box.append(el('p','',plot.note||'정산된 비용이 없습니다.'));return}
    const {values,color}=plot.series[0],total=sum(values);
    const body=el('div','composition'),legend=el('div','amount-list');
    if(source){
      const ratio=el('div','funding-ratio');
      ratio.append(el('strong','',share(values[0],total)),el('span','','회사 지원 비중'));
      const bar=el('div','funding-bar');
      values.forEach((n,i)=>{
        const part=el('span');part.style.width=100*n/total+'%';part.style.backgroundColor=color[i];bar.append(part)
      });
      body.append(ratio,bar)
    }else{
      const ring=el('div','cost-ring'),canvas=el('canvas');
      canvas.setAttribute('aria-hidden','true');ring.append(canvas);body.append(ring);
      const cost=el('div','time-caption');
      cost.append(el('span','','총비용'),el('strong','',won(total)));
      box.append(cost);
      box.append(body);
      charts.push(new Chart(canvas,{type:'doughnut',data:{labels:plot.labels,datasets:[{data:values,backgroundColor:color,borderWidth:2,hoverOffset:3}]},
        options:{maintainAspectRatio:false,cutout:'68%',animation:motion?{duration:680,easing:'easeOutCubic'}:false,
          plugins:{legend:{display:false},tooltip:{enabled:false}}}}))
    }
    plot.labels.forEach((label,i)=>{
      const row=el('div','amount-row');
      row.append(dot(color[i]),el('span','',label),el('strong','',won(values[i])),el('span','',share(values[i],total)));
      legend.append(row)
    });
    body.append(legend);box.append(body);
    if(plot.note)box.append(el('small','',plot.note))
  }
  const compact = n => Math.abs(n)>=1e8?fmt(Math.round(n/1e6)/100)+'억':
    Math.abs(n)>=1e4?fmt(Math.round(n/1000)/10)+'만':fmt(n);
  function timeChart(box,plot,motion){
    const holder=el('div','time-plot'),canvas=el('canvas');
    canvas.setAttribute('role','img');canvas.setAttribute('aria-label',plot.title+' · 원');
    holder.append(canvas);box.append(holder);
    const {trend,comparison,series,labels}=plot;
    const totals=labels.map((_,i)=>comparison?series[1].values[i]:sum(series.map(s=>s.values[i])));
    const peak=totals.indexOf(Math.max(...totals));
    const annotations={
      id:'timelineValues',
      beforeDatasetsDraw(chart){
        const {ctx,chartArea:a}=chart;
        if(trend){
          const fill=ctx.createLinearGradient(0,a.top,0,a.bottom);
          fill.addColorStop(0,series[0].color+'55');fill.addColorStop(1,series[0].color+'04');
          chart.getDatasetMeta(0).dataset.options.backgroundColor=fill
        }
      },
      afterDatasetsDraw(chart){
        const {ctx,chartArea:a}=chart,slot=a.width/labels.length;
        const size=chart.width>=800?14:chart.width>=450?13:12;
        ctx.save();ctx.textBaseline='middle';ctx.font='bold '+size+'px "Malgun Gothic",sans-serif';
        const meta=chart.getDatasetMeta(comparison?1:0);
        const short=totals.some(n=>ctx.measureText(won(n)).width>slot-5);
        totals.forEach((value,i)=>{
          const item=meta.data[i];
          const top=Math.min(...series.map((_,j)=>chart.getDatasetMeta(j).data[i].getProps(['y'],true).y));
          if(trend&&i!==labels.length-1&&i!==0&&(slot<44||i%3!==2||i>=labels.length-2))return;
          const label=short?compact(value):won(value);
          const w=ctx.measureText(label).width;
          if(!trend&&slot<40&&i!==peak&&i!==labels.length-1)return;
          if(!trend&&slot<40&&peak===labels.length-2&&i===labels.length-1)return;
          const x=Math.max(w/2+2,Math.min(item.x,chart.width-w/2-2));
          ctx.textAlign='center';
          ctx.fillStyle=i===peak?'#4435bd':'#31425d';
          ctx.fillText(label,x,Math.max(10,top-13),Math.max(40,(trend?slot*2:slot)-4))
        });
        ctx.restore()
      }
    };
    return new Chart(canvas,{
      type:trend?'line':'bar',plugins:[annotations],
      data:{labels,datasets:series.map((s,i)=>({
        label:s.name,data:s.values,backgroundColor:comparison&&i===1?s.color+'aa':s.color,
        ...(trend?{fill:true,borderColor:s.color,borderWidth:3,pointBackgroundColor:'#fff',pointBorderColor:s.color,
          pointBorderWidth:2,pointRadius:ctx=>ctx.dataIndex===labels.length-1?4:2.5,pointHoverRadius:5,cubicInterpolationMode:'monotone'}:
          comparison&&i===0?{type:'line',borderColor:'#25375a',borderWidth:2,borderDash:[5,4],pointRadius:3,pointBorderColor:'#fff',pointBackgroundColor:'#25375a',order:0}:
          {borderRadius:5,borderSkipped:'bottom',maxBarThickness:48,barPercentage:.83,categoryPercentage:.76,order:1})
      }))},
      options:{responsive:true,maintainAspectRatio:false,
        animation:motion&&!trend?{duration:510,easing:'easeOutCubic',delay:c=>c.type==='data'&&c.mode==='default'?c.dataIndex*18:0}:false,
        layout:{padding:{top:24,right:5}},interaction:{mode:'index',intersect:false},
        scales:{
          x:{offset:true,stacked:!!plot.monthly,grid:{display:false},border:{display:false},
            ticks:{autoSkip:false,maxRotation:0,color:'#4a5973',font:{size:12},callback(i){return this.chart.width<445?i+1:labels[i]}}},
          y:{beginAtZero:true,stacked:!!plot.monthly,border:{display:false},grid:{color:'#e9edf4',drawTicks:false},
            ticks:{padding:6,maxTicksLimit:5,precision:0,color:'#566681',font:{size:12},callback:compact}}
        },
        plugins:{legend:{display:false},tooltip:{padding:12,displayColors:true,
          callbacks:{label:c=>c.dataset.label+'  '+won(c.raw),
            footer:items=>plot.monthly&&series.length>1?'합계  '+won(totals[items[0].dataIndex]):''}}}
      }
    })
  }
  function trends(grid,monthly,comparison,trend,summary,expand,charts,motion){
    const monthlyBox=el('section','monthly');grid.append(monthlyBox);
    const addLegend=(box,plot)=>{
      const legend=el('div','time-legend');
      for(const series of plot.series){
        const item=el('span');
        const previous=plot.comparison&&series===plot.series[0];
        item.append(previous?el('i','previous-line'):dot(series.color),series.name);legend.append(item)
      }
      box.append(legend)
    };
    let current;
    function monthlyView(compare){
      if(current){current.destroy();charts.splice(charts.indexOf(current),1)}
      monthlyBox.replaceChildren();
      const plot=compare?comparison:monthly;
      const head=el('div','plot-heading');
      head.append(el('h2','',compare?'전년 동기 대비 지원금':'월별 지원금'));
      if(comparison.labels.length){
        const change=el('button','compare-switch','전년 비교');
        change.setAttribute('aria-pressed',String(compare));
        change.onclick=()=>{monthlyView(!compare);monthlyBox.querySelector('.compare-switch').focus()};
        head.append(change)
      }
      head.append(requestZoom(plot,expand));monthlyBox.append(head);
      const caption=el('div','time-caption');
      if(compare){
        const [prior,now]=comparison.series.map(s=>sum(s.values));
        caption.append(el('span','','전년 대비'),el('strong','',now===prior?'변동 없음':won(Math.abs(now-prior))+(now>prior?' 증가':' 감소')));
        if(summary.areas.some(a=>!a.previous))caption.append(el('small','',comparison.note))
      }else caption.append(el('span','','정산 지원금'),el('strong','',won(sum(monthly.series.map(s=>sum(s.values))))));
      addLegend(caption,plot);monthlyBox.append(caption);
      current=timeChart(monthlyBox,plot,motion);charts.push(current)
    }
    monthlyView(false);
    const cumulative=panel(grid,'cumulative','월별 누적 사용액',trend,expand);
    const cap=el('div','time-caption');
    cap.append(el('strong','',won(trend.series[0].values.at(-1))),el('small','',summary.prior?'이전 사용액 '+won(summary.prior)+' 포함':'1월부터 누적'));
    cumulative.append(cap);charts.push(timeChart(cumulative,trend,motion))
  }
  function render({output,summary,expand,charts}){
    const grid=el('div','graphs analysis-grid');output.append(grid);
    const motion=!window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const plots=report.series(summary);
    const [monthly,usage,average,count,visits,unique,trend,comparison,funding,cost]=plots;
    const mean=summary.unique?Math.round(summary.paid/summary.unique):null;
    metric(grid,count,'count','정산 건수',summary.count,'확정된 정산 기준',expand);
    metric(grid,visits,'visits','총참여자',summary.visits,'비회원 포함 · 연인원',expand);
    metric(grid,unique,'unique','실참여자',summary.unique,'사번 기준 · 중복 제외',expand);
    metric(grid,average,'average','인당 평균 지원금',mean,'정산 지원금 ÷ 실참여자',expand);
    budget(grid,usage,summary,expand);
    trends(grid,monthly,comparison,trend,summary,expand,charts,motion);
    composition(grid,funding,true,expand,charts,motion);
    composition(grid,cost,false,expand,charts,motion);
  }
  return {render,examples,exampleReport,icon};
})();
