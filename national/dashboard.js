// 데이터 접근은 서버 권한과 부모 창의 실시간 자격을 모두 통과해야 한다.
(async function(){
 'use strict';
 const $=id=>document.getElementById(id), output=$('output'),main=document.querySelector('main');
 const dialog=$('editor'),status=$('status');
 const r=parent===window || !window.frameElement ? null : parent.ClubRegions;
 const close=()=>{window.frameElement?.remove();parent.document.getElementById('national-open')?.focus()};
 $('back').onclick=close;
 const mode=r?.consoleMode,review=mode==='review';
 const fail=e=>{status.className='';status.textContent=e?.message||'이 화면을 볼 권한이 없습니다.'};
 if(!mode || window.frameElement.id!=='national-console'){
   $('back').onclick=()=>location.replace('../');fail();return
 }
 if(review){
   $('back').textContent=parent.AppState.isAdminMode?'관리자 페이지':'사용자 페이지';
   document.querySelector('h1').append(node('small','개발자 · 정산 규정 편집 가능'));
 }
 const db=r.raw,uid=parent.AppState.firebaseAuth.currentUser.uid;
 const get=async path=>(await db.ref(path).once('value')).val();
 const thisYear=new Date().getFullYear(),month=new Date().getMonth()+1;
 const fmt=n=>n.toLocaleString('ko-KR'), won=n=>fmt(n)+'원',pct=(x,y)=>y?(100*x/y).toFixed(1)+'%':'–';
 const sum=(list,field)=>list.reduce((n,x)=>n+x[field],0);
 const tabs=['전체 현황','클럽별 현황','차트','지역·권한 관리','예산 관리','정산 규정','예산 요청','연간 결산'];
 if(review)tabs.push('지역 상세');
 let year=thisYear,scope='',nav=0,model,gen=0,charts=[],sort='support',ascending=false,query='';
 function node(tag,label,cls){const el=document.createElement(tag);if(label!=null)el.textContent=label;if(cls)el.className=cls;return el}
 function btn(title,fn){const el=node('button',title);el.type='button';el.onclick=()=>Promise.resolve().then(fn).catch(fail);return el}
 function section(h,root=output){const el=node('section');if(h)el.append(node('h2',h));root.append(el);return el}
 function table(root,headers,rows){
  const t=node('table'),head=t.createTHead().insertRow(),body=t.createTBody();
  if(headers.length>2)t.classList.add('stack');
  if(headers.some(h=>typeof h!=='string'))t.classList.add('sortable');
  headers.forEach(h=>{const item=node('th');item.append(h);head.append(item)});
  for(const values of rows){
    const tr=body.insertRow();
    values.forEach((v,i)=>{
      const cell=tr.insertCell();
      cell.dataset.label=head.cells[i].textContent.replace(/ [↑↓]$/,'');
      cell.append(v)
    })
  }
  root.append(t)
 }
 function promptFields(title,fields,save,description='',action='national'){
  const allowed=()=>r.consoleMode===mode&&(action==='report'||(action==='rules'?r.canSetRules():r.isNational));
  if(!allowed())return;
  const form=dialog.querySelector('form'),area=$('fields');
  dialog.querySelector('h2').textContent=title;
  area.replaceChildren(node('p',description));$('error').textContent='';
  fields.forEach(([key,label,v])=>{
    const select=Array.isArray(v),control=node(select?'select':'input');
    if(select)v.forEach(([k,txt])=>control.add(new Option(txt,k)));
    else {control.type='number';control.value=v;control.min=0;control.step=1;control.required=true}
    control.name=key;
    const field=node('label',label);field.append(control);area.append(field);
  });
  form.onsubmit=async event=>{
    event.preventDefault();
    const submit=form.querySelector('[type=submit]');if(submit.disabled)return;
    submit.disabled=true;
    try{
      if(!allowed())throw Error('조회 및 변경 권한을 확인하세요.');
      await save(Object.fromEntries(new FormData(form)));
      dialog.close();
    }catch(e){$('error').textContent=e.message}
    finally{submit.disabled=false}
  };
  dialog.showModal()
 }
 $('cancel').onclick=()=>dialog.close();
 function collect(b,previous,office,members,requests){
   const rows=b.groups.map(g=>{
    const paid=sum(g.entries,'finalSupportAmount'),budget=Number(g.club.budget||0),prior=Number(g.club.priorUsed||0);
    const people=new Set(g.entries.flatMap(e=>Object.values(e.attendees||{}).map(p=>String(p.employeeId||'')).filter(Boolean)));
    return {id:g.id,region:b.area,name:g.club.name,chartColor:g.club.chartColor,count:g.entries.length,people,unique:people.size,
      label:r.names[b.area]+' '+g.club.name,budget,prior,support:prior+paid,left:budget-prior-paid,rate:budget?(prior+paid)/budget:0}
   });
   const monthly=Array(12).fill(0),cost=[0,0,0];let self=0,paid=0;
   for(const g of b.groups)for(const e of g.entries){
      const m=Number(String(e.settlementDate||e.date||'').slice(5,7));
      if(m>=1&&m<=12)monthly[m-1]+=e.finalSupportAmount;
      paid+=e.finalSupportAmount;
      self+=Number(e.totalSelfPay??(e.totalCost-e.finalSupportAmount));
      for(const item of Object.values(e.expenseItems||{})){
        const pos=['EVENT','FACILITY','PRIZE'].indexOf(item.category);
        if(pos>=0)cost[pos]+=Number(item.amount||0)
      }
   }
   const support=sum(rows,'support');
   return {id:b.area,name:r.names[b.area],rows,limit:b.total,support,paid,self,monthly,cost,previous,
     groups:review?b.groups:undefined,
     left:b.total-support,revision:b.revision,allocated:sum(rows,'budget'),office:office||{},members:members||{},requests:requests||{}}
 }
 async function load(){
   const latest=++gen;
   main.hidden=true;status.className='';status.textContent='정산 자료를 확인하고 있습니다.';
   try{
    const chairUid=await get('nationalControl/uid');
    if(r.consoleMode!==mode||(!review&&chairUid!==uid))throw Error('총회장 접근이 잠겨 있습니다.');
    const account=await get('national/years/'+year)||{};
    const areas=await Promise.all(r.viewIds.map(async id=>{
     const [b,office,members,requests]=await Promise.all([parent.RegionArchive.fetchYear(id,year,true),get('regionOffices/'+id),get('regionMembers/'+id),get('budgetRequests/'+id)]);
     const prev=b.previous;
     const previous=prev.length?Array(12).fill(0):null;
     for(const e of prev){const m=Number(String(e.settlementDate||e.date).slice(5,7));if(m>=1&&m<=12)previous[m-1]+=e.finalSupportAmount}
     return collect(b,previous,office,members,requests)
    }));
    const chairName=review&&chairUid ? await get('users/'+chairUid+'/name') : null;
    if(latest!==gen||r.consoleMode!==mode)return;
    const assigned=sum(areas,'limit'),total=account.total??assigned;
    const allIds=new Set(areas.flatMap(a=>a.rows.flatMap(x=>[...x.people])));
    for(const area of areas){
      const ids=new Set(Object.values(area.members).map(m=>m.employeeId).filter(Boolean).map(String));
      area.registered=ids.size;area.active=[...ids].filter(id=>allIds.has(id)).length;
    }
    const colors={};
    for(const a of areas){
      const map=parent.getClubColorMap(Object.fromEntries(a.rows.map(c=>[c.id,{name:c.name,chartColor:c.chartColor}])));
      for(const c of a.rows)colors[c.label]=c.color=parent.clubColorFor(c.name,map,1);
    }
    model={areas,assigned,total,account,year,colors,chairUid,chairName};
    status.textContent='';main.hidden=false;render();
   }catch(e){
    if(latest!==gen)return;
    fail(e);status.append(btn('다시 시도',load))
   }
 }
 const shown=()=>model.areas.filter(a=>!scope||scope===a.id);
 function metrics(root,data){
    const section=node('section',null,'metrics');
    for(const [label,n] of data){const group=node('div',label);group.append(node('strong',n));section.append(group)}
    root.append(section)
 }
 function areaList(){
   const box=section('지역별 집행 현황');
   table(box,['지역','클럽 수','배정액','클럽 배정액','사용액','잔여 예산','소진율'],shown().map(a=>[
    btn(a.name,()=>{scope=a.id;nav=review?8:1;render()}),String(a.rows.length),won(a.limit),won(a.allocated),won(a.support),won(a.left),pct(a.support,a.limit)
   ]))
 }
 function clubList(){
  const box=section('클럽별 사용 현황');
  const input=node('input');input.type='search';input.placeholder='클럽명 검색';input.value=query;
  const host=node('div');box.append(input,host);
  function filter(){
    const fields={label:'클럽명',count:'정산 건수',unique:'실참석',budget:'배정 예산',support:'사용액',left:'잔여 예산',rate:'소진율'};
    const rows=shown().flatMap(a=>a.rows).filter(c=>c.label.toLowerCase().includes(query.toLowerCase()));
    rows.sort((a,b)=>(ascending?1:-1)*(sort==='label'?a.label.localeCompare(b.label,'ko'):a[sort]-b[sort]));
    host.replaceChildren();
    table(host,Object.entries(fields).map(([k,v])=>btn(v+(k===sort?(ascending?' ↑':' ↓'):''),()=>{ascending=k===sort?!ascending:k==='label';sort=k;filter()})),
      rows.map(c=>[c.label,c.count+'건',c.unique+'명',won(c.budget),won(c.support),won(c.left),pct(c.support,c.budget)]));
    host.append(node('p',rows.length+'개 클럽 · 사용액 '+won(sum(rows,'support'))+' · 잔액 '+won(sum(rows,'left'))));
  }
  filter();input.oninput=()=>{query=input.value;filter()}
 }
 function officers(){
  if(review){
    const person=model.areas.flatMap(a=>Object.values(a.members)).find(m=>m.uid===model.chairUid);
    const name=model.chairUid?(model.chairName||person?.name||'지정됨 · 이름 미확인'):'미지정';
    section('총회장').append(node('p',name+' · '+(r.enabled?'운영 중':'기능 잠금')));
  }
  const box=section('지역 운영진 · 조회 전용');
  const directory=node('div','운영진을 확인하고 있습니다.');box.append(directory);
  const areas=shown();
  Promise.all(areas.map(async a=>{
    const [office,members,legacy]=await Promise.all([get('regionOffices/'+a.id),get('regionMembers/'+a.id),
      a.id==='dongtan'?r.dongtanOfficers():{}]);
    const names={...members,...legacy};
    const chair=office?.chair||Object.keys(legacy).find(k=>legacy[k].legacyRole==='president');
    const name=k=>names[k]?.name||'지정됨 · 이름 미확인';
    const keys=new Set([...Object.keys(legacy),...Object.keys(office?.admins||{})]);
    const admins=[...keys].filter(k=>k!==chair&&(office?.admins?.[k]??(legacy[k]?.legacyRole==='admin'))).map(name);
    return [a.name,chair?name(chair):'미지정',admins.join(', ')||'미지정']
  })).then(rows=>{
    if(!box.isConnected||mode!==r.consoleMode)return;
    directory.replaceChildren();table(directory,['지역','회장','관리자'],rows)
  }).catch(()=>{directory.textContent='운영진을 불러오지 못했습니다. 새로고침해 주세요.'});
  if(review)return;
  box.append(btn('총회장 권한 이관',()=>{
   const people=model.areas.flatMap(a=>Object.values(a.members).filter(m=>m.uid!==uid).map(m=>[m.uid,a.name+' '+m.name]));
   promptFields('총회장 권한 이관',[['next','후임자',people]],async v=>{
     if(!people.some(([id])=>id===v.next))throw Error('후임자를 선택하세요.');
     if(!confirm('총회장 권한을 즉시 이관합니다. 계속할까요?'))return;
     await db.ref().update({'nationalControl/uid':v.next,['national/transfers/'+db.ref('national/transfers').push().key]:{from:uid,to:v.next,at:Date.now()}});
     close()
   },'이관하면 현재 계정의 총회장 권한이 즉시 종료됩니다.')
  }))
 }
 // 지역 정산 앱의 로그인·자동 저장과 분리해서 조회한다. 요청 확인이나 로그 삭제도 수행하지 않는다.
 function regionDetails(){
   const choices=section(scope?null:'조회할 지역을 선택하세요');
   choices.className='region-choices';
   const bar=node('div',null,'tools');
   for(const area of model.areas){
     const choice=btn(area.name,()=>{scope=area.id;render()});
     choice.setAttribute('aria-pressed',String(scope===area.id));
     if(scope===area.id)choice.className='primary';
     bar.append(choice);
   }
   choices.append(bar);
   if(!scope)return;
   const [area]=shown();
   choices.append(node('small',area.name+' · '+(r.valid(scope)?'공개 지역':'미공개 지역')+' · 조회 전용'));
   const clubs=section(area.name+' 클럽 운영 현황');
   if(!area.groups.length)clubs.append(node('p','등록된 클럽이 없습니다.'));
   else table(clubs,['클럽','운영 상태','배정 예산','사용액','잔여 예산','지원 한도 초과','시설비 전액'],area.rows.map((c,i)=>{
     const {club}=area.groups[i];
     return [c.name,club.closed?'운영 종료':'운영 중',won(c.budget),won(c.support),won(c.left),
       club.allowOverLimitSupport?'승인':'미승인',club.allowFacilityFullBudget?'승인':'미승인']
   }));
   const history=section(year+'년 정산 이력');
   const entries=area.groups.flatMap(g=>g.entries).sort(parent.compareHistoryEntriesNewestFirst);
   const money=n=>Number.isFinite(n)?won(n):'–';
   if(!entries.length)history.append(node('p','해당 연도 정산 이력이 없습니다.'));
   else table(history,['행사일','클럽','정산인','총비용','회사 지원금','자부담'],entries.map(e=>[
     parent.getHistoryEntryYmd(e)||'–',e.clubName||'–',e.creatorName||'–',
     money(e.totalCost),money(e.finalSupportAmount),money(e.totalSelfPay)
   ]));
   const roster=section('현재 지역 가입 회원');
   const members=Object.values(area.members).sort((a,b)=>a.name.localeCompare(b.name,'ko'));
   if(!members.length)roster.append(node('p','등록된 회원이 없습니다.'));
   else table(roster,['이름','사번'],members.map(m=>[m.name,m.employeeId||'–']));
   for(const [key,title] of [['requests','요청사항'],['auditLogs','작업 로그']]){
     const box=section(title+' · 전체 기간');
     let cursor;
     const more=btn(title+' 보기',async()=>{
       more.disabled=true;
       try{
         const ref=r.ref(area.id,key).orderByKey();
         const snap=await (cursor?ref.endBefore(cursor):ref).limitToLast(31).once('value');
         if(!box.isConnected||r.consoleMode!==mode)return;
         const page=[];
         snap.forEach(item=>{page.push(item);return false});
         const hasMore=page.length>30;
         if(hasMore)page.shift();
         cursor=page[0]?.key;
         for(const item of page.reverse()){
           const record=item.val();
           if(key==='auditLogs'&&parent.AppState.isExcludedAuditEvent(record))continue;
           const when=record.createdAt||record.timestamp||record.clientTimestamp;
           const line=node('p',when?new Date(when).toLocaleString('ko-KR')+' · ':'');
           line.append(node('strong',record.userName||record.actorName||'–'),
             node('span',' · '+(key==='requests'?record.message:record.summary)));
           box.append(line)
         }
         if(!hasMore&&!box.querySelector('p'))box.append(node('p','표시할 내역이 없습니다.'));
         if(!hasMore)more.remove();
         else {more.textContent='이전 내역 더 보기';box.append(more)}
       }finally{more.disabled=false}
     });
     box.append(more)
   }
 }
 function render(){
   charts.forEach(c=>c.destroy());charts=[];output.replaceChildren();
   if(status.className==='saved'){status.className='';status.textContent=''}
   document.body.classList.toggle('chart-view',nav===2);
   $('expand').hidden=nav!==2;
   if(nav!==2)setExpanded(false);
   $('scope').value=scope;$('year').value=year;
   $('menu').replaceChildren(...tabs.map((t,i)=>{const b=btn(t,()=>{nav=i;render()});if(i===nav)b.className='active';return b}));
   if(nav===0){
    const group=shown(),limit=scope?group[0].limit:model.total;
    metrics(output,[[scope?'지역 예산':'전사 총예산',won(limit)],['사용액',won(sum(group,'support'))],['잔여 예산',won(limit-sum(group,'support'))],
        [scope?'클럽 미배정':'지역 미배정',won(limit-(scope?group[0].allocated:model.assigned))]]);
    chartsView(true);areaList()
   }
   if(nav===1)clubList();
   if(nav===2)chartsView(false);
   if(nav===3)officers();
   if(nav===4)budgets();
   if(nav===5)policies();
   if(nav===6)requests();
   if(nav===7)reports()
   if(nav===8&&review)regionDetails()
 }
 const options=()=>model.areas.map(a=>[a.id,a.name]);
 function budgets(){
    const box=section('예산 배정 및 이동');
    metrics(box,[['전사 총예산',won(model.total)],['배정액',won(model.assigned)],['미배정액',won(model.total-model.assigned)],['예산 연도',year+'년']]);
    const editable=!review&&year>=thisYear;
    if(editable)box.append(btn('총예산 설정',()=>promptFields('전사 총예산 설정',[['amount','총예산 (원)',model.total]],v=>apply(Number(v.amount),{},'전사 총예산 설정'))));
    table(box,['지역','배정 예산','클럽에 배정','이동 가능액',...(editable?['조정']:[])],shown().map(a=>{
      const tools=node('div');
      if(editable)tools.append(btn('추가 배정',()=>allocate(a)),btn('예산 이동',()=>{
        promptFields(a.name+'에서 이동',[['to','받는 지역',options().filter(([id])=>id!==a.id)],['amount','이동 금액 (원)',0]],async v=>{
          const n=Number(v.amount);if(!Number.isSafeInteger(n)||n<=0||n>a.limit-a.allocated)throw Error('이동 가능액을 확인하세요.');
          const receiver=model.areas.find(b=>b.id===v.to&&b.id!==a.id);
          if(!receiver)throw Error('다른 지역을 선택하세요.');
          await apply(model.total,{[a.id]:a.limit-n,[receiver.id]:receiver.limit+n},a.name+' → '+receiver.name+' '+won(n))
        },'이동 가능액 '+won(a.limit-a.allocated))
      }));
      return [a.name,won(a.limit),won(a.allocated),won(a.limit-a.allocated),...(editable?[tools]:[])]
    }));
    const log=section('최근 예산 변경 내역');
    Object.values(model.account.changes||{}).sort((a,b)=>b.at-a.at).slice(0,30).forEach(e=>log.append(node('p',new Date(e.at).toLocaleString('ko-KR')+' · '+e.summary)))
 }
 function allocate(a,request=null){
   promptFields(a.name+' 추가 배정',[['amount','배정액 (원)',request?.amount||0]],async v=>{
    const n=Number(v.amount);
    if(!Number.isSafeInteger(n)||n<=0||n>model.total-model.assigned)throw Error('미배정 예산을 확인하세요.');
    await apply(model.total,{[a.id]:a.limit+n},a.name+' 추가 배정 '+won(n),request?.path,n)
   },'전사 미배정 '+won(model.total-model.assigned))
 }
 async function apply(total,changes,summary,request,n){
    if(year<thisYear||!Number.isSafeInteger(total)||total<0||!r.isNational)throw Error('연도와 총예산을 확인하세요.');
    const prefix='national/years/'+year+'/';
    const updates={[prefix+'total']:total,[prefix+'revision']:(model.account.revision||0)+1};
    let allocated=0;
    for(const a of model.areas){
     const v=changes[a.id]??a.limit;
     if(!Number.isSafeInteger(v)||v<a.allocated||v<a.support)throw Error(a.name+' 지역의 배정액 또는 사용액보다 적습니다.');
     allocated+=v;
     if(v===a.limit)continue;
     updates[r.path(a.id,'yearlyClubTotalBudget/'+year)]=v;
     if(year===thisYear)updates[r.path(a.id,'clubTotalBudget')]=v;
     updates[r.path(a.id,'settlementRevision')]=a.revision+1
    }
    if(allocated>total)throw Error('전사 총예산을 초과합니다.');
    if(request)updates[request+'/result']={by:uid,at:Date.now(),amount:n};
    updates[prefix+'changes/'+db.ref('national').push().key]={summary,by:uid,at:Date.now(),total,changes};
    await db.ref().update(updates);await load()
 }
 function requests(){
   const box=section('지역별 추가 배정 요청');
   for(const a of shown())for(const [key,item] of Object.entries(a.requests)){
    if(item.year!==year)continue;
    const line=node('p',a.name+' · '+won(item.amount)+' · '+item.reason+'　');
    const path='budgetRequests/'+a.id+'/'+key;
    if(item.result)line.append(node('strong',item.result.amount?won(item.result.amount)+' 승인':'반려'));
    else if(review)line.append(node('strong','검토 대기'));
    else if(year>=thisYear)line.append(btn('배정 검토',()=>allocate(a,{...item,path})),btn('반려',async()=>{
     if(confirm('이 요청을 반려할까요?')){await db.ref(path+'/result').set({by:uid,at:Date.now(),amount:0});await load()}
    }));
    box.append(line)
   }
   if(box.childElementCount===1)box.append(node('p','해당 연도 요청이 없습니다.'))
 }
 function policies(){
    const box=section(year+'년 전사 공통 정산 규정');
    const rules=parent.AppState.getRulesForYear(year);
    const labels={limit1:'가 한도',limit2:'나 한도',rate2:'나 자부담 비율',limit3:'다 한도',rate3:'다 초과분 비율',deduction4:'라 공제액',facilityLimit:'시설·장비 한도',prizeLimit:'상품비 한도'};
    const fields=Object.entries(labels).map(([k,label])=>[k,label+(k.startsWith('rate')?' (%)':' (원)'),k.startsWith('rate')?Math.round(rules[k]*100):rules[k]]);
    const list=node('dl',null,'policies');
    for(const [key,label,v] of fields){
      const item=node('div');item.dataset.rule=key;
      item.append(node('dt',labels[key]),node('dd',fmt(v)+(key.startsWith('rate')?'%':'원')));list.append(item)
    }
    box.append(list);
    if(!r.canSetRules()||year<thisYear)return;
    const save=async next=>{
      const latest=parent.AppState.getRulesForYear(year);
      if(Object.keys(labels).some(k=>latest[k]!==rules[k]))throw Error('다른 화면에서 규정이 변경됐습니다. 창을 닫고 새 값을 확인하세요.');
      try{
        if(next)await parent.AppState.updateRules(next,year);
        else await parent.AppState.resetRules(year);
        status.textContent=year+'년 공통 정산 규정을 저장했습니다.';
        status.className='saved';
      }catch(error){
        parent.reportSaveFailure?.('공통 정산 규정 저장',error,{notify:false});
        throw error
      }
    };
    const edit=btn('구간과 비율 설정',()=>promptFields(year+'년 공통 정산 규정',fields,async values=>{
      const next={...rules};
      for(const [k,label] of fields){
       const v=Number(values[k]),percent=k.startsWith('rate');
       if(!Number.isSafeInteger(v)||v<0||percent&&v>100||k.endsWith('Limit')&&!v)throw Error(label+' 확인 필요');
       next[k]=percent?v/100:v
      }
      if(next.limit1>=next.limit2||next.limit2>=next.limit3||next.deduction4>next.limit3)throw Error('구간 순서와 공제액을 확인하세요.');
      await save(next)
    },year+'년 전국 모든 클럽에 공통 적용합니다.','rules'));
    edit.className='primary';
    const actions=node('div',null,'tools');
    actions.append(edit,btn('기본값 복원',async()=>{if(confirm(year+'년 기준을 초기화할까요?'))await save(null)}));
    box.append(node('small','저장한 규정은 같은 연도의 관리자 페이지에도 바로 반영됩니다.'),actions)
 }
 function reports(){
   const box=section('연간 결산 자료');
   box.append(btn('연간 결산 PPT',exportReport));
   for(const a of shown())box.append(btn(a.name+' 보관 자료 조회',()=>parent.RegionArchive.open(a.id,true,year)))
 }
 function currentReport(){return window.NationalReport.describe(model,shown(),year===thisYear?month:12)}
 function exportReport(){
   const a=currentReport();
   promptFields('연간 결산 PPT',[['detail','보고서 구성',[['full','상세본'],['brief','요약본']]]],async v=>{
    await window.NationalReport.download(a,v.detail==='full',parent.AppState.getRulesForYear(year))
   },a.title+' · '+a.clubs.length+'개 클럽 · 정산 '+a.count+'건 · 지원금 '+won(a.paid)+' · 개인 명단 제외','report')
 }
 function setExpanded(on){
   document.body.classList.toggle('expanded',on);
   $('expand').textContent=on?'전체 화면 종료':'차트 전체 화면';
   $('expand').setAttribute('aria-pressed',String(on));
   if(on)window.scrollTo(0,0)
 }
 $('expand').onclick=()=>setExpanded(!document.body.classList.contains('expanded'));
 window.addEventListener('keydown',e=>{
   if(e.key==='Escape'&&!document.querySelector('dialog[open]'))setExpanded(false)
 });
 const compactWon=n=>Math.abs(n)>=100000000?fmt(Math.round(n/10000000)/10)+'억':
    Math.abs(n)>=10000?fmt(Math.round(n/1000)/10)+'만':fmt(n);
 const valueText=(plot,n)=>fmt(n)+plot.unit;
 function drawPlot(card,plot,large=false){
   const pie=plot.type==='doughnut', horizontal=!!plot.horizontal, monthly=!!plot.monthly;
   const area=node('div',null,'plot'),canvas=node('canvas');
   canvas.setAttribute('role','img');canvas.setAttribute('aria-label',plot.title+' ('+plot.unit+')');
   area.append(canvas);card.append(area);
   if(horizontal){area.classList.add('ranking');area.style.setProperty('--count',plot.labels.length)}
   const values=plot.series[0].values;
   const total=pie?values.reduce((s,n)=>s+n,0):0;
   if(pie){
     const list=node('ul',null,'pie-values');
     plot.labels.forEach((label,i)=>{
       const row=node('li'),marker=node('i');
       marker.style.backgroundColor=plot.series[0].color[i];
       row.append(marker,node('span',label),node('strong',won(values[i])),node('span',pct(values[i],total)));
       list.append(row)
     });
     card.append(list)
   }
   // 가로 막대는 오른쪽에 원 단위 값을 정렬하고, 월별 막대는 동탄 차트와 같이 월 합계를 표시한다.
   const dataLabels={
     id:'nationalValues',
     beforeLayout(chart){
       if(!horizontal)return;
       const {ctx,width}=chart;
       ctx.save();
       ctx.font=(large?13:11)+'px "Malgun Gothic",sans-serif';
       const left=Math.max(...plot.labels.map(name=>ctx.measureText(name).width))+10;
       ctx.font='700 '+(large?14:width<420?11:12)+'px "Malgun Gothic",sans-serif';
       const right=Math.max(...values.map(n=>ctx.measureText(valueText(plot,n)).width))+10;
       ctx.restore();
       chart.options.layout.padding={left:Math.min(left,width*.42),right:Math.min(right,width*.37),top:1,bottom:1}
     },
     afterDatasetsDraw(chart){
       const {ctx,chartArea:box,width}=chart;
       ctx.save();ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#233455';
       ctx.font='700 '+(large?14:width<420?11:12)+'px "Malgun Gothic",sans-serif';
       const meta=chart.getDatasetMeta(0);
       if(pie){
         const arc=meta.data[0];
         if(arc&&arc.innerRadius>=29)ctx.fillText(won(total),arc.x,arc.y,arc.innerRadius*1.9);
       }else if(horizontal){
         ctx.textAlign='right';
         meta.data.forEach((bar,i)=>{
           ctx.save();
           ctx.font=(large?13:11)+'px "Malgun Gothic",sans-serif';ctx.fillStyle='#374760';
           ctx.fillText(plot.labels[i],box.left-7,bar.y,box.left-8);
           ctx.restore();
           ctx.fillStyle=plot.pct?parent.getUsageRiskColor(values[i],true):'#233455';
           ctx.fillText(valueText(plot,values[i]),width-1,bar.y,width-box.right-6)
         });
       }else{
         const slot=box.width/plot.labels.length;
         meta.data.forEach((bar,i)=>{
           const bars=plot.series.map((s,j)=>({el:chart.getDatasetMeta(j).data[i],n:s.values[i]}));
           const top=Math.min(...bars.map(b=>b.el.y));
           const label=(amount,x,y)=>{
             let text=valueText(plot,amount);
             if(plot.unit==='원'&&ctx.measureText(text).width>slot-4)text=compactWon(amount);
             ctx.fillText(text,x,y,Math.max(1,slot-3))
           };
           if(plot.comparison){
             const x=chart.scales.x.getPixelForTick(i);
             bars.forEach((b,j)=>{
               ctx.fillStyle=j?'#4338b2':'#52647d';
               label(b.n,x,top-10-j*15)
             })
           }else label(bars.reduce((s,b)=>s+b.n,0),bar.x,top-10)
         })
       }
       ctx.restore()
     }
   };
   const axis={beginAtZero:true,stacked:monthly,border:{display:false},grid:{color:'#edf0f6'},
      ticks:{maxTicksLimit:5,precision:plot.pct?1:0,font:{size:11},callback:n=>plot.unit==='원'?compactWon(n):fmt(n)+plot.unit},
      ...(plot.pct?{suggestedMax:100}:{}),...(horizontal?{display:false}:{})};
   const categories={stacked:monthly,border:{display:false},grid:{display:false},
     ticks:{autoSkip:false,maxRotation:0,color:'#374760',font:{size:large?13:11},padding:3}};
   return new Chart(canvas,{
     type:pie?'doughnut':'bar',plugins:[dataLabels],
     data:{labels:plot.labels,datasets:plot.series.map(s=>({label:s.name,data:s.values,backgroundColor:s.color,
       ...(pie?{borderWidth:2}:{borderRadius:3,maxBarThickness:large?46:36})}))},
     options:{maintainAspectRatio:false,animation:false,indexAxis:horizontal?'y':'x',cutout:pie?'66%':undefined,
       layout:{padding:{top:pie||horizontal?0:plot.comparison?36:22}},
       scales:pie?{}:horizontal?{x:axis,y:{display:false}}:{x:categories,y:axis},
       plugins:{legend:{display:!pie&&plot.series.length>1,position:'bottom',onClick:()=>{},
         labels:{boxWidth:12,boxHeight:8,padding:7,font:{size:11},color:'#374760'}},
         tooltip:{callbacks:{label:c=>c.dataset.label+' '+valueText(plot,c.raw)}}}}
   })
 }
 const detail=$('chart-detail');
 let enlarged;
 $('close-chart').onclick=()=>detail.close();
 detail.onclose=()=>{enlarged?.destroy();$('detail-body').replaceChildren()};
 function expandPlot(plot){
   $('chart-detail-title').textContent=year+'년 · '+(r.names[scope]||'전국')+' · '+plot.title;
   const body=$('detail-body');
   detail.showModal();
   enlarged=drawPlot(body,plot,true);
   table(body,[plot.horizontal?'클럽':plot.monthly||plot.comparison?'월':'항목',...plot.series.map(s=>s.name)],
    plot.labels.map((name,i)=>[name,...plot.series.map(s=>valueText(plot,s.values[i]))]))
 }
 function chartsView(short){
   const root=node('div',null,'graphs');output.append(root);
   const list=window.NationalReport.series(currentReport());
   for(const plot of (short?list.slice(0,2):list)){
     const card=section(null,root),header=node('div',null,'chart-heading');
     header.append(node('h2',plot.title));card.append(header);
     card.classList.toggle('monthly',!!plot.monthly);
     card.classList.toggle('comparison',!!plot.comparison);
     card.classList.toggle('donut',plot.type==='doughnut');
     card.classList.toggle('participation',!!plot.pct&&!plot.horizontal);
     if(!plot.labels.length){card.append(node('p','해당 기간의 집계 자료가 없습니다.'));continue}
     const more=btn('확대',()=>expandPlot(plot));
     more.setAttribute('aria-label',plot.title+' 확대');header.append(more);
     charts.push(drawPlot(card,plot));
     if(plot.note)card.append(node('small',plot.note));
   }
 }
 for(let y=thisYear+1;y>=Math.min(2026,thisYear);y--)$('year').add(new Option(y+'년',y));
 $('scope').add(new Option('전국',''));
 r.viewIds.forEach(k=>$('scope').add(new Option(r.names[k],k)));
 $('year').onchange=()=>{year=Number($('year').value);load()};
 $('scope').onchange=()=>{scope=$('scope').value;render()};
 $('report').onclick=exportReport;$('reload').onclick=load;
 window.addEventListener('club-rules-change',()=>{
   if(nav===5&&model&&!main.hidden){output.replaceChildren();policies()}
 });
 await load()
})();
