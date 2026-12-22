// 화면과 PowerPoint 보고서에서 동일한 범위, 금액, 그래프 자료를 사용한다.
window.NationalReport = (() => {
    const sum=(rows,key)=>rows.reduce((n,r)=>n+r[key],0);
    const fmt=v=>v.toLocaleString('ko-KR'), won=v=>fmt(v)+'원';
    const percent=(n,d)=>d?Math.round(1000*n/d)/10:0;
    const regionColors={dongtan:'#6458E7',naju:'#10A997',yeouido:'#E79B28'};
    // 중복을 제외한 지역 실참여자 수와 전국 합계는 각각의 범위에서 다시 센다.
    const participants=clubs=>new Set(clubs.flatMap(c=>[...c.people]));
    // 확정 이력의 참석자 수에는 비회원이 포함되지 않는다. 인원수가 없는 이전 이력만 명단 길이로 보완한다.
    function attendance(entries){
        const people=new Set();
        let visits=0;
        for(const e of entries){
            const list=Object.values(e.attendees||{}).filter(Boolean);
            const members=Number(e.memberCount),guests=Number(e.nonMemberCount);
            visits+=Number.isSafeInteger(members)&&members>0?members:list.length;
            if(Number.isSafeInteger(guests)&&guests>0)visits+=guests;
            for(const p of list){
                const id=String(p.employeeId||'').trim();
                if(id)people.add(id);
            }
        }
        return {visits,people,unique:people.size};
    }
    function monthBuckets(entries){
        const buckets=Array.from({length:12},()=>[]);
        for(const e of entries){
            const m=Number(String(e.settlementDate||e.date||'').slice(5,7));
            if(Number.isInteger(m)&&m>=1&&m<=12)buckets[m-1].push(e)
        }
        return buckets
    }
    function settlementFacts(entries){
        let paid=0,self=0;
        const cost=[0,0,0];
        for(const e of entries){
            const support=Number(e.finalSupportAmount??0);
            paid+=support;
            self+=Number(e.totalSelfPay??(e.totalCost-support));
            for(const item of Object.values(e.expenseItems||{})){
                const pos=['EVENT','FACILITY','PRIZE'].indexOf(item.category);
                if(pos>=0)cost[pos]+=Number(item.amount||0)
            }
        }
        return {paid,self,cost,count:entries.length,...attendance(entries)}
    }
    function describe(model,areas,months,scope=''){
        const clubs=areas.flatMap(a=>a.rows);
        const year=model.year,name=scope?areas[0].name:'전국';
        return {name,year,months,areas,clubs,count:sum(clubs,'count'),paid:sum(areas,'paid'),visits:sum(clubs,'visits'),unique:participants(clubs).size,
            title:year+'년 '+name+' 클럽 결산 · 1~'+months+'월',
            limit:scope?areas[0].limit:model.total,
            prior:sum(clubs,'prior'),support:sum(clubs,'support')};
    }
    // 소진율 반올림으로 80% 주의 또는 100% 소진 경계를 넘기지 않는다.
    function usage(used,limit){
        if(!limit)return null;
        const raw=100*used/limit;
        for(const digits of [1,2,3,4,5,6]){
            const value=Number(raw.toFixed(digits));
            if([80,100].every(n=>Math.sign(value-n)===Math.sign(raw-n)) && (value||!raw))return value
        }
        return raw
    }
    function clubPlot(rows,k,name,unit){
        return {title:'클럽별 '+name,labels:rows.map(c=>c.label),unit,horizontal:true,pct:k==='rate',club:true,rows,
            series:[{name,values:rows.map(c=>k==='rate'?usage(c.support,c.budget):c[k]),color:rows.map(c=>c.color)}]}
    }
    function clubSeries(report){
        return [['사용액','support','원'],['소진율','rate','%'],['잔여 예산','left','원'],['정산 건수','count','건'],['실참석 인원','unique','명']].map(([name,k,unit])=>{
            const rows=report.clubs.filter(c=>k!=='rate'||c.budget>0).sort((a,b)=>b[k]-a[k]);
            return clubPlot(rows,k,name,unit)
        })
    }
    function series(report){
        const {areas,months,paid}=report,labels=Array.from({length:months},(_,i)=>i+1+'월');
        const charts=[];
        function add(title,labels,series,unit,options={}){charts.push({title,labels,series,unit,...options})}
        const one=(name,values,color)=>[{name,values,color}];
        add('지역별 월간 지원금',labels,areas.map(a=>({name:a.name,values:a.monthly.slice(0,months),color:regionColors[a.id]})),'원',{monthly:true});
        function region(title,unit,value,options={}){
            const data=areas.map(a=>({area:a,n:value(a)})).filter(row=>row.n!=null);
            add('지역별 '+title,data.map(x=>x.area.name),one(title,data.map(x=>x.n),data.map(x=>regionColors[x.area.id])),unit,
                {horizontal:true,pct:unit==='%',...options})
        }
        // 백분율만 막대 길이에 사용하고, 같은 지역의 잔여 금액은 수치로 병기한다.
        add('지역별 예산 소진율·잔여 예산',areas.map(a=>a.name),
            one('소진율',areas.map(a=>usage(a.support,a.limit)),areas.map(a=>regionColors[a.id])),
            '%',{horizontal:true,pct:true,risk:true,balances:areas.map(a=>a.left)});
        region('인당 평균 지원금','원',a=>a.unique?Math.round(a.paid/a.unique):null,
            {note:'정산 지원금 ÷ 실참여자 수 · 원 단위 반올림',empty:'사번이 확인된 참여자가 없습니다.'});
        region('정산 건수','건',a=>a.count,{activity:true});
        region('총참여자','명',a=>a.visits,{activity:true,note:'비회원을 포함한 행사별 참석 인원의 합계입니다.'});
        region('실참여자','명',a=>a.unique,{activity:true,note:'같은 사번은 지역 안에서 한 번만 셉니다.'});
        let running=report.prior;
        const cumulative=labels.map((_,i)=>running+=areas.reduce((n,a)=>n+a.monthly[i],0));
        const trendColor=areas.length===1?regionColors[areas[0].id]:'#6458E7';
        add(report.name+' 월별 누적 사용액',labels,one('누적 사용액',cumulative,trendColor),
            '원',{trend:true,note:'이전 사용액과 해당 월까지의 지원금 합계입니다.'});
        const prior=areas.filter(a=>a.previous);
        const comparison=y=>labels.map((_,i)=>prior.reduce((n,a)=>n+a[y][i],0));
        add('전년 동기 대비 지원금',prior.length?labels:[],[{name:(report.year-1)+'년',values:comparison('previous'),color:'#9CAEC9'},
            {name:report.year+'년',values:comparison('monthly'),color:trendColor}],'원',{comparison:true,note:'비교 대상 '+prior.map(a=>a.name).join(', '),empty:'비교할 전년도 정산 내역이 없습니다.'});
        const pie={type:'doughnut'};
        const payment=paid+sum(areas,'self');
        add('회사 지원금과 개인 자부담',payment?['회사 지원금','개인 자부담']:[],one('재원별 결제액',[paid,sum(areas,'self')],['#605AD9','#E79B28']),'원',pie);
        const costs=[0,1,2].map(i=>areas.reduce((n,a)=>n+a.cost[i],0));
        const missing=payment-costs.reduce((n,v)=>n+v,0);
        const categories=['행사비','시설·장비비','상품비'];
        if(missing>0){costs.push(missing);categories.push('미분류')}
        add('비용 항목별 비중',payment&&missing>=0?categories:[],one('용도별 결제액',costs,['#605AD9','#10A997','#E79B28','#78859A']),'원',{...pie,note:missing?'세부 항목과 총액이 일치하지 않는 과거 자료가 있습니다.':''});
        const keys=['monthly','budget','average','count','visits','unique','trend','comparison','payment','cost'];
        return charts.map((plot,index)=>({...plot,key:keys[index]}));
    }
    function hex(s){
        if(s.startsWith('#'))return s.slice(1);
        const rgb=s.match(/\d+/g);return rgb?rgb.slice(0,3).map(n=>Number(n).toString(16).padStart(2,'0')).join(''):'605AD9'
    }
    async function download(report,detailed,rules,includeClubs=false){
        const ppt=new PptxGenJS(),font='Malgun Gothic',ink='17253E';
        ppt.layout='LAYOUT_WIDE';ppt.title=report.title;
        const text=(p,t,x,y,w,h,fontSize,bold=false,color=ink)=>p.addText(t,{x,y,w,h,margin:0,fontFace:font,fontSize,bold,color});
        function slide(title,sub){
            const p=ppt.addSlide();p.background={color:'FFFFFF'};
            text(p,title,.65,.35,12,.67,28,true);
            text(p,sub,.65,1.12,12,.41,15,false,'50617D');
            text(p,report.title,.65,6.96,12,.25,10,false,'50617D');
            return p;
        }
        const cover=ppt.addSlide();cover.background={color:'F8FAFC'};
        text(cover,'3M 사내 클럽',.82,.85,11,.5,20,true,'594EDF');
        text(cover,report.year+'년 '+report.name+' 결산 보고',.82,2.55,12,1,40,true);
        text(cover,'1월부터 '+report.months+'월까지의 정산 내역',.85,3.9,11,.5,19,false,'50617D');
        const table=(p,headers,rows,widths)=>{
            const cells=[headers,...rows].map((row,i)=>row.map((v,j)=>({text:String(v),options:{align:j?'right':'left',color:i?ink:'FFFFFF',fill:i?(i%2?'F2F5FB':'FFFFFF'):ink,bold:!i||!j}})));
            p.addTable(cells,{x:.65,y:1.85,w:12,colW:widths,rowH:Math.min(.65,4.75/cells.length),autoPage:false,fontFace:font,fontSize:13,border:{type:'none'},valign:'middle',margin:.06});
        };
        const summary=slide('예산 집행 현황',report.clubs.length+'개 클럽 · 정산 '+report.count+'건 · 총참여자 '+fmt(report.visits)+'명 · 실참여자 '+fmt(report.unique)+'명 · 총예산 '+won(report.limit));
        table(summary,['지역','지역 예산','클럽 배정액','누적 사용액','잔여 예산'],report.areas.map(a=>[a.name,won(a.limit),won(a.allocated),won(a.support),won(a.left)]),[1.6,2.6,2.6,2.6,2.6]);
        text(summary,'잔여 예산 '+won(report.limit-report.support)+'    정산 지원금 '+won(report.paid)+'    이전 사용액 '+won(report.prior),.65,5.47,12,.55,17,true);
        const plots=series(report);
        if(includeClubs)plots.push(...clubSeries(report));
        for(const chart of plots){
            const rows=chart.labels.length;if(!rows)continue;
            const size=chart.horizontal?10:rows;
            for(let start=0;start<(detailed?rows:Math.min(size,rows));start+=size){
                const end=Math.min(start+size,rows);
                const subtitle=chart.balances?'잔여 예산  '+chart.labels.map((name,i)=>name+' '+won(chart.balances[i])).join('   ·   '):
                    chart.club?(start+1)+'~'+end+'위 (전체 '+rows+'개)':chart.note||'';
                const p=slide(chart.title+' ('+chart.unit+')',subtitle);
                const colors=Array.isArray(chart.series[0].color)?chart.series[0].color.slice(start,end):chart.series.map(s=>s.color);
                const pie=chart.type==='doughnut';
                const dataset=chart.series.map(s=>({name:s.name,labels:chart.labels.slice(start,end),values:s.values.slice(start,end).map(n=>n==null?null:chart.pct?n/100:n)}));
                p.addChart(pie?ppt.ChartType.doughnut:ppt.ChartType.bar,dataset,{x:.72,y:1.75,w:11.88,h:4.95,
                    chartColors:colors.map(hex),varyColors:dataset.length===1,showLegend:pie||dataset.length>1,legendPos:'t',
                    legendFontFace:font,catAxisLabelFontFace:font,valAxisLabelFontFace:font,dataLabelFormatFontFace:font,
                    barDir:chart.horizontal?'bar':'col',barGrouping:chart.monthly?'stacked':'clustered',gapSizePct:65,
                    ...(dataset.some(s=>s.values.some(n=>n<0))?{}:{valAxisMinVal:0}),
                    showValue:dataset.length===1&&!pie,showPercent:pie,dataLabelPosition:pie?'bestFit':'outEnd',
                    valAxisLabelFormatCode:chart.pct?'0%':'#,##0',dataLabelFormatCode:chart.pct?'0.0#####%':'#,##0'});
            }
        }
        if(detailed){
            table(slide('전사 정산 규정','적용 연도 '+report.year+'년'),['항목','정산 기준'],[
                ['가 구간 한도',won(rules.limit1)],['나 구간 한도와 비율',won(rules.limit2)+' / '+percent(rules.rate2,1)+'%'],
                ['다 구간 한도와 초과분 비율',won(rules.limit3)+' / '+percent(rules.rate3,1)+'%'],['라 구간 공제액',won(rules.deduction4)],
                ['상품비 연간 한도',won(rules.prizeLimit)],['시설·장비 인당 한도',won(rules.facilityLimit)]],[5,7]);
            if(includeClubs)for(const a of report.areas)for(let i=0;i<a.rows.length;i+=10){
                table(slide(a.name+' 클럽별 집행 내역',won(a.allocated)+' 배정, '+won(a.support)+' 사용'),
                    ['클럽','정산','총참여자','실참여자','배정액','사용액','잔액'],a.rows.slice(i,i+10).map(c=>[c.name,c.count+'건',c.visits+'명',c.unique+'명',won(c.budget),won(c.support),won(c.left)]),[2.15,.8,1.3,1.3,2.15,2.15,2.15])
            }
        }
        const fileName=report.year+'년_'+report.name+'_클럽결산_'+(includeClubs?'클럽별상세':detailed?'상세':'요약')+'.pptx';
        const zip=await JSZip.loadAsync(await ppt.write({outputType:'arraybuffer'}));
        const types='[Content_Types].xml';
        zip.file(types,(await zip.file(types).async('string')).replace(/<Override\b[^>]*\/>/g,entry=>{
            const part=entry.match(/PartName="\/(ppt\/slideMasters\/slideMaster\d+\.xml)"/);
            return part&&!zip.file(part[1])?'':entry;
        }));
        const a=document.createElement('a');a.download=fileName;
        a.href=URL.createObjectURL(await zip.generateAsync({type:'blob',compression:'DEFLATE',mimeType:'application/vnd.openxmlformats-officedocument.presentationml.presentation'}));
        document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),60000);
    }
    return {describe,series,clubPlot,clubSeries,download,regionColors,participants,attendance,monthBuckets,settlementFacts,usage};
})();
