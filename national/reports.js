// 화면과 PowerPoint 보고서에서 동일한 범위, 금액, 그래프 자료를 사용한다.
window.NationalReport = (() => {
    const sum=(rows,key)=>rows.reduce((n,r)=>n+r[key],0);
    const fmt=v=>v.toLocaleString('ko-KR'), won=v=>fmt(v)+'원';
    const percent=(n,d)=>d?Math.round(1000*n/d)/10:0;
    function describe(model,areas,months){
        const clubs=areas.flatMap(a=>a.rows);
        const year=model.year,name=areas.length===1?areas[0].name:'전국';
        return {name,year,months,areas,clubs,count:sum(clubs,'count'),paid:sum(areas,'paid'),
            title:year+'년 '+name+' 클럽 결산 · 1~'+months+'월',
            limit:areas.length===1?areas[0].limit:model.total,
            prior:sum(clubs,'prior'),support:sum(clubs,'support')};
    }
    const regionColors={dongtan:'#6458E7',naju:'#10A997',yeouido:'#E79B28'};
    function series(report){
        const {areas,clubs,months,paid}=report,labels=Array.from({length:months},(_,i)=>i+1+'월');
        const charts=[];
        function add(title,labels,series,unit,options={}){charts.push({title,labels,series,unit,...options})}
        const one=(name,values,color)=>[{name,values,color}];
        add('지역별 월간 지원금',labels,areas.map(a=>({name:a.name,values:a.monthly.slice(0,months),color:regionColors[a.id]})),'원',{monthly:true});
        const areaLabels=areas.map(a=>a.name),colors=areas.map(a=>regionColors[a.id]);
        add('지역별 예산 배정',areaLabels,one('지역 예산',areas.map(a=>a.limit),colors),'원');
        function rank(title,k,unit){
            const sorted=clubs.filter(c=>k!=='rate'||c.budget>0).sort((a,b)=>b[k]-a[k]);
            const values=sorted.map(c=>k==='rate'?percent(c.support,c.budget):c[k]);
            add(title,sorted.map(c=>c.label),one(title,values,sorted.map(c=>c.color)),unit,{horizontal:true,pct:k==='rate'})
        }
        rank('클럽별 사용액','support','원');rank('클럽별 소진율','rate','%');
        rank('클럽별 잔여 예산','left','원');rank('클럽별 정산 건수','count','건');
        const groups=areas.filter(a=>a.registered);
        add('지역별 가입 회원 참여율',groups.map(a=>a.name),one('참여율',groups.map(a=>percent(a.active,a.registered)),groups.map(a=>regionColors[a.id])),'%',
            {pct:true,note:'소속이 확인된 가입 회원 기준. 사번 중복 제외'});
        rank('클럽별 실참석 인원','unique','명');
        const pie={type:'doughnut'};
        const payment=paid+sum(areas,'self');
        add('회사 지원금과 개인 자부담',payment?['회사 지원금','개인 자부담']:[],one('재원별 결제액',[paid,sum(areas,'self')],['#605AD9','#E79B28']),'원',pie);
        const costs=[0,1,2].map(i=>areas.reduce((n,a)=>n+a.cost[i],0));
        const missing=payment-costs.reduce((n,v)=>n+v,0);
        const categories=['행사비','시설·장비비','상품비'];
        if(missing>0){costs.push(missing);categories.push('미분류')}
        add('비용 항목별 비중',payment&&missing>=0?categories:[],one('용도별 결제액',costs,['#605AD9','#10A997','#E79B28','#78859A']),'원',{...pie,note:missing?'세부 항목과 총액이 일치하지 않는 과거 자료가 있습니다.':''});
        const prior=areas.filter(a=>a.previous);
        const comparison=y=>labels.map((_,i)=>prior.reduce((n,a)=>n+a[y][i],0));
        add('전년 동기 대비 지원금',prior.length?labels:[],[{name:(report.year-1)+'년',values:comparison('previous'),color:'#9CAEC9'},
            {name:report.year+'년',values:comparison('monthly'),color:'#6458E7'}],'원',{comparison:true,note:'비교 대상 '+prior.map(a=>a.name).join(', ')});
        return charts;
    }
    function hex(s){
        if(s.startsWith('#'))return s.slice(1);
        const rgb=s.match(/\d+/g);return rgb?rgb.slice(0,3).map(n=>Number(n).toString(16).padStart(2,'0')).join(''):'605AD9'
    }
    async function download(report,detailed,rules){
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
        const summary=slide('예산 집행 현황',report.clubs.length+'개 클럽, 정산 '+report.count+'건, 총예산 '+won(report.limit));
        table(summary,['지역','지역 예산','클럽 배정액','누적 사용액','잔여 예산'],report.areas.map(a=>[a.name,won(a.limit),won(a.allocated),won(a.support),won(a.left)]),[1.6,2.6,2.6,2.6,2.6]);
        text(summary,'잔여 예산 '+won(report.limit-report.support)+'    정산 지원금 '+won(report.paid)+'    이전 사용액 '+won(report.prior),.65,5.47,12,.55,17,true);
        for(const chart of series(report)){
            const rows=chart.labels.length;if(!rows)continue;
            const size=chart.horizontal?10:rows;
            for(let start=0;start<(detailed?rows:Math.min(size,rows));start+=size){
                const end=Math.min(start+size,rows);
                const subtitle=chart.horizontal?(start+1)+'~'+end+'위 (전체 '+rows+'개)':chart.note||'';
                const p=slide(chart.title+' ('+chart.unit+')',subtitle);
                const colors=Array.isArray(chart.series[0].color)?chart.series[0].color.slice(start,end):chart.series.map(s=>s.color);
                const pie=chart.type==='doughnut';
                const dataset=chart.series.map(s=>({name:s.name,labels:chart.labels.slice(start,end),values:s.values.slice(start,end).map(n=>chart.pct?n/100:n)}));
                p.addChart(pie?ppt.ChartType.doughnut:ppt.ChartType.bar,dataset,{x:.72,y:1.75,w:11.88,h:4.95,
                    chartColors:colors.map(hex),varyColors:dataset.length===1,showLegend:pie||dataset.length>1,legendPos:'t',
                    legendFontFace:font,catAxisLabelFontFace:font,valAxisLabelFontFace:font,dataLabelFormatFontFace:font,
                    barDir:chart.horizontal?'bar':'col',barGrouping:'clustered',gapSizePct:65,valAxisMinVal:0,
                    showValue:dataset.length===1&&!pie,showPercent:pie,dataLabelPosition:pie?'bestFit':'outEnd',
                    valAxisLabelFormatCode:chart.pct?'0%':'#,##0',dataLabelFormatCode:chart.pct?'0.0%':'#,##0'});
            }
        }
        if(detailed){
            table(slide('전사 정산 규정','적용 연도 '+report.year+'년'),['항목','정산 기준'],[
                ['가 구간 한도',won(rules.limit1)],['나 구간 한도와 비율',won(rules.limit2)+' / '+percent(rules.rate2,1)+'%'],
                ['다 구간 한도와 초과분 비율',won(rules.limit3)+' / '+percent(rules.rate3,1)+'%'],['라 구간 공제액',won(rules.deduction4)],
                ['상품비 연간 한도',won(rules.prizeLimit)],['시설·장비 인당 한도',won(rules.facilityLimit)]],[5,7]);
            for(const a of report.areas)for(let i=0;i<a.rows.length;i+=10){
                table(slide(a.name+' 클럽별 집행 내역',won(a.allocated)+' 배정, '+won(a.support)+' 사용'),
                    ['클럽','정산','실참석','배정액','사용액','잔액'],a.rows.slice(i,i+10).map(c=>[c.name,c.count+'건',c.unique+'명',won(c.budget),won(c.support),won(c.left)]),[2.45,1,1.2,2.45,2.45,2.45])
            }
        }
        const fileName=report.year+'년_'+report.name+'_클럽결산_'+(detailed?'상세':'요약')+'.pptx';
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
    return {describe,series,download};
})();
