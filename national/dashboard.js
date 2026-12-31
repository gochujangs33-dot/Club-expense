// 데이터 접근은 서버 권한과 부모 창의 실시간 자격을 모두 통과해야 한다.
(async function(){
 'use strict';
 const $=id=>document.getElementById(id), output=$('output'),main=document.querySelector('main');
 const dialog=$('editor'),status=$('status');
 const r=parent===window || !window.frameElement ? null : parent.ClubRegions;
 const close=()=>{window.frameElement?.remove();parent.document.getElementById('national-open')?.focus()};
 $('back').onclick=close;
 const mode=r?.consoleMode,review=mode==='review',developer=r?.developer();
 const fail=e=>{status.className='';status.textContent=e?.message||'이 화면을 볼 권한이 없습니다.'};
 if(!mode || window.frameElement.id!=='national-console'){
   $('back').onclick=()=>location.replace('../');fail();return
 }
 if(review){
   $('back').textContent=parent.AppState.isAdminMode?'관리자 페이지':'사용자 페이지';
   document.querySelector('h1').append(node('small',r.enabled?'개발자 · 지역 및 정산 규정 관리':'개발자 · 지역·예산 및 정산 규정 관리'));
 }
 if(r.consoleOnly)$('back').textContent='닫기';
 const db=r.raw,uid=parent.AppState.firebaseAuth.currentUser.uid;
 const get=async path=>(await db.ref(path).once('value')).val();
 const thisYear=new Date().getFullYear(),month=new Date().getMonth()+1;
 const fmt=n=>n.toLocaleString('ko-KR'), won=n=>fmt(n)+'원',pct=(x,y)=>y?(100*x/y).toFixed(1)+'%':'–';
 const sum=(list,field)=>list.reduce((n,x)=>n+Number(x[field]??0),0);
 const tabs={overview:'전국 현황·예산',analysis:'지역별 분석',compare:'연도별 비교',offices:'지역·권한 관리',
   policies:'정산 규정',reports:'연간 결산'};
 const canReadAudit=()=>r.consoleMode===mode&&(r.isNational||r.developer());
 const canManageBudget=()=>r.consoleMode===mode&&(r.isNational||(review&&r.developer()&&!r.enabled));
 const editableBudget=()=>nav==='overview'&&canManageBudget()&&year>=thisYear&&year<=thisYear+1;
 const budgetRegion=id=>['active','preparing'].includes(r.catalog[id]?.status);
 if(canReadAudit())tabs.audit='총회장 로그';
 if(developer)Object.assign(tabs,{details:'지역 상세',clubs:'클럽별 현황'});
 const report=window.NationalReport;
 const analysis=window.RegionalAnalysis;
 for(const [id,symbol] of [['back','back'],['report','download'],['reload','reload']])$(id).prepend(analysis.icon(symbol));
 if(!review)document.querySelector('h1').append(node('small','총회장'));
 const adminYear=review&&!r.enabled&&r.active==='dongtan'&&parent.AppState.isAdminMode
   ?parent.AppState.getActiveQueryYear():thisYear;
 let demo=false,demoScope='',comparisonOpened=false,regularYear=adminYear>=Math.min(2026,thisYear)&&adminYear<=thisYear+1?adminYear:thisYear;
 const comparisonYears={actual:{base:thisYear-1,target:thisYear},example:{base:2025,target:2026}};
 const selectedYears=()=>demo?comparisonYears.example:comparisonYears.actual;
 let year=regularYear,scope='',nav=location.hash==='#offices'?'offices':'overview',model,gen=0,charts=[],clubId='';
 const regionStatus={preparing:'준비 중',active:'운영 중',stopped:'운영 중지'};
 let savingArea=false;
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
  return t
 }
 // 예산 입력칸에는 천 단위 쉼표를 표시하고 숫자를 중간에서 고칠 때도 커서 위치를 유지한다.
 function setupBudgetAmount(control,initial){
   control.type='text';control.inputMode='numeric';control.autocomplete='off';control.required=true;
   control.value=fmt(initial);
   control.addEventListener('input',event=>{
     const raw=control.value,digits=raw.replace(/,/g,'');
     const valid=/^\d+$/.test(digits)&&Number.isSafeInteger(Number(digits));
     control.setCustomValidity(raw&&!valid?'금액은 원 단위 정수로 입력하세요.':'');
     if(!valid)return;
     const formatted=fmt(Number(digits));
     if(raw===formatted)return;
     const right=raw.slice(control.selectionStart).replace(/,/g,'').length;
     let pos=formatted.length;
     for(let remaining=right;remaining&&pos>0;){
       if(formatted[--pos]!==',')remaining--;
     }
     if(event.inputType==='deleteContentBackward'&&formatted[pos-1]===',')pos--;
     control.value=formatted;
     control.setSelectionRange(pos,pos)
   })
 }
 function promptFields(title,fields,save,description='',action='national',preview){
  const allowed=()=>r.consoleMode===mode&&(action==='report'||(action==='rules'?r.canSetRules():action==='budget'?editableBudget():r.isNational));
  if(!allowed())return;
  const form=dialog.querySelector('form'),area=$('fields');
  dialog.querySelector('h2').textContent=title;
  area.replaceChildren(node('p',description));$('error').textContent='';
  fields.forEach(([key,label,v])=>{
    const select=Array.isArray(v),control=node(select?'select':'input');
    if(select)v.forEach(([k,txt])=>control.add(new Option(txt,k)));
    else if(action==='budget'&&key==='amount')setupBudgetAmount(control,v);
    else {control.type='number';control.value=v;control.min=0;control.step=1;control.required=true}
    control.name=key;
    const field=node('label',label);field.append(control);area.append(field);
  });
  const readFields=()=>{
    const values=Object.fromEntries(new FormData(form));
    if(action==='budget'){
      const digits=values.amount.replace(/,/g,'');
      values.amount=/^\d+$/.test(digits)?digits:NaN
    }
    return values
  };
  if(preview){
    const panel=node('div',null,'budget-preview');
    panel.setAttribute('aria-live','polite');
    const draw=()=>{
      $('error').textContent='';
      const {lines,error}=preview(readFields());
      panel.replaceChildren(node('h3','변경 전후'));
      const list=node('div',null,'budget-preview-list');
      const headings=node('div',null,'budget-preview-row budget-preview-heading');
      headings.append(node('span','항목'),node('span','변경 전'),node('span',''),node('span','변경 후'));
      list.append(headings);
      for(const [label,before,after] of lines){
        const row=node('div',null,'budget-preview-row');
        row.append(node('span',label),node('span',won(before)),node('span','→'),node('strong',after==null?'–':won(after)));
        list.append(row)
      }
      panel.append(list);
      if(error)panel.append(node('p',error,'budget-preview-error'))
    };
    area.append(panel);form.oninput=draw;form.onchange=draw;draw()
  }else{form.oninput=null;form.onchange=null}
  form.onsubmit=async event=>{
    event.preventDefault();
    const submit=form.querySelector('[type=submit]');if(submit.disabled)return;
    submit.disabled=true;
    try{
      if(!allowed())throw Error('조회 및 변경 권한을 확인하세요.');
      await save(readFields());
      dialog.close();
    }catch(e){$('error').textContent=e.message}
    finally{submit.disabled=false}
  };
  dialog.showModal()
 }
 $('cancel').onclick=()=>dialog.close();
 function collect(b,previous,office,members){
   const rows=b.groups.map(g=>{
    const paid=sum(g.entries,'finalSupportAmount'),budget=Number(g.club.budget||0),prior=Number(g.club.priorUsed||0);
    return {id:g.id,region:b.area,name:g.club.name,chartColor:g.club.chartColor,count:g.entries.length,...report.attendance(g.entries),
      label:r.names[b.area]+' '+g.club.name,budget,prior,support:prior+paid,left:budget-prior-paid,rate:budget?(prior+paid)/budget:0}
   });
   const entries=b.groups.flatMap(g=>g.entries);
   const buckets=report.monthBuckets(entries);
   const {paid,self,cost}=report.settlementFacts(entries);
   const periods=buckets.map(report.settlementFacts),monthly=periods.map(p=>p.paid);
   const support=sum(rows,'support');
   return {id:b.area,name:r.names[b.area],rows,limit:b.total,support,paid,self,monthly,cost,previous,periods,
     count:sum(rows,'count'),visits:sum(rows,'visits'),unique:report.participants(rows).size,groups:developer?b.groups:undefined,
     hasBudget:b.hasBudget,otherYears:Object.fromEntries(Object.entries(b.otherYears).map(([y,items])=>[y,window.YearComparison.facts(items)])),
     left:b.total-support,revision:b.revision,allocated:sum(rows,'budget'),office:office||{},members:members||{}}
 }
 // 비공개 통합 화면에서는 지역 관리자가 저장한 총액을 동탄 배정액으로 바로 사용한다.
 // 같은 연결을 쓰는 관리자 페이지의 구독은 그대로 두고, 이 화면의 연도별 구독만 해제한다.
 let stopBudgetSync,savingBudget=false;
 window.addEventListener('pagehide',()=>{++gen;stopBudgetSync?.()});
 function watchDongtanBudget(version){
   if(!review||r.enabled)return;
   const area=model.allAreas.find(a=>a.id==='dongtan');
   if(!area)return;
   const selected=model.year,ref=r.ref(area.id,'yearlyClubTotalBudget/'+selected);
   let sequence=0;
   const active=()=>version===gen&&year===selected&&r.consoleMode===mode&&!r.enabled;
   const failed=()=>{if(active())status.textContent='동탄 예산을 동기화할 수 없습니다. 새로고침해 주세요.'};
   const changed=async snapshot=>{
     const request=++sequence;
     try{
       const value=await parent.RegionArchive.resolveTotal(area.id,selected,snapshot.val());
       if(!active()||request!==sequence||savingBudget)return;
       const limit=value??0;
       if(area.limit===limit&&area.hasBudget===(value!=null))return;
       // 지역 관리자가 예산을 저장하면 지역 버전도 갱신된다. 이전 미리보기로 저장하지 않는다.
       const revision=(await r.ref(area.id,'settlementRevision').once('value')).val()??0;
       if(!active()||request!==sequence||savingBudget)return;
       if(revision===area.revision+1)area.revision=revision;
       if(nav==='overview'&&dialog.open)dialog.close();
       area.hasBudget=value!=null;
       area.limit=limit;
       area.left=limit-area.support;
       model.assigned=sum(model.areas,'limit');
       model.total=model.account.total??model.assigned;
       if(demo||!['overview','analysis','compare','reports','offices'].includes(nav))return;
       render();
       if(detail.open&&nav==='analysis')enlarged?.refreshBudget?.(currentReport());
     }catch(error){if(request===sequence)failed()}
   };
   ref.on('value',changed,failed);
   stopBudgetSync=()=>ref.off('value',changed)
 }
 async function load(){
   const latest=++gen;
   stopBudgetSync?.();stopBudgetSync=null;
   main.hidden=true;status.className='';status.textContent='정산 자료를 확인하고 있습니다.';
   try{
    const chairUid=await get('nationalControl/uid');
    if(r.consoleMode!==mode||(!review&&chairUid!==uid))throw Error('총회장 접근이 잠겨 있습니다.');
    const account=await get('national/years/'+year)||{};
    const allAreas=await Promise.all(r.viewIds.map(async id=>{
     const [b,office,members]=await Promise.all([parent.RegionArchive.fetchYear(id,year,true),get('regionOffices/'+id),get('regionMembers/'+id)]);
     const prev=b.otherYears[year-1]||[];
     const previous=prev.length?Array(12).fill(0):null;
     for(const e of prev){const m=Number(String(e.settlementDate||e.date).slice(5,7));if(m>=1&&m<=12)previous[m-1]+=Number(e.finalSupportAmount??0)}
     return collect(b,previous,office,members)
    }));
    const chairName=review&&chairUid ? await get('users/'+chairUid+'/name') : null;
    if(latest!==gen||r.consoleMode!==mode)return;
    // 운영 중지로 배정액과 확정 이력이 사라지거나 미배정액으로 되돌아가면 안 된다.
    const areas=allAreas.filter(a=>r.valid(a.id)||r.catalog[a.id].status==='stopped'||a.limit>0);
    Object.assign(report.regionColors,r.colors);
    const assigned=sum(areas,'limit'),total=account.total??assigned;
    const colors={};
    for(const a of allAreas){
      const map=parent.getClubColorMap(Object.fromEntries(a.rows.map(c=>[c.id,{name:c.name,chartColor:c.chartColor}])));
      for(const c of a.rows)colors[c.label]=c.color=parent.clubColorFor(c.name,map,1);
    }
    model={areas,allAreas,assigned,total,account,year,colors,chairUid,chairName,version:r.version};
    status.textContent='';main.hidden=false;render();
    watchDongtanBudget(latest);
   }catch(e){
    if(latest!==gen)return;
    fail(e);status.append(btn('다시 시도',load))
   }
 }
 const developerView=()=>developer&&['details','clubs'].includes(nav);
 const available=()=>{
   if(nav==='offices'||editableBudget()||developer&&['analysis','compare','details','clubs','reports'].includes(nav))return model.allAreas;
   if(review&&nav==='overview')return model.allAreas;
   return model.areas
 };
 const shown=()=>available().filter(a=>!scope||scope===a.id);
 function navigate(key,region=scope,id=''){
   if(!Object.hasOwn(tabs,key))return;
   if(nav!=='compare')regularYear=year;
   if(key!==nav||!['analysis','compare'].includes(key)){demo=false;demoScope=''}
   if(key==='compare'&&!comparisonOpened){
     comparisonOpened=true;
     if(thisYear===2026&&!model.allAreas.some(a=>year===thisYear-1?a.count:a.otherYears[thisYear-1]?.count))demo=true
   }
   nav=key;scope=region;clubId=id;
   const next=key==='compare'?comparisonYears.actual.target:regularYear;
   if(year!==next){year=next;load()}else render();
   window.scrollTo(0,0)
 }
 function usageLabel(used,limit){
   const rate=report.usage(used,limit),label=node('span',rate==null?'–':rateText(rate),'usage');
   if(rate!=null)label.style.color=parent.getUsageRiskColor(rate,true);
   return label
 }
 // 예산 이동 후에는 해당 지역의 클럽 배정액과 기존 사용액을 모두 유지해야 한다.
 const transferable=area=>Math.max(0,area.limit-Math.max(area.allocated,area.support));
 function overview(){
   const a=report.describe(model,model.areas,year===thisYear?month:12);
   const editable=editableBudget(),free=model.total-model.assigned;
   const guide=section(null);guide.className='budget-guide';
   const guideTitle=node('h2',year+'년 예산 관리 안내');
   const disclosure=btn('펼치기',()=>{
     const expanded=disclosure.getAttribute('aria-expanded')==='true';
     disclosure.setAttribute('aria-expanded',String(!expanded));
     disclosure.textContent=expanded?'펼치기':'접기'
   });
   disclosure.className='guide-toggle';
   disclosure.setAttribute('aria-expanded','false');
   disclosure.setAttribute('aria-label','예산 관리 안내');
   guideTitle.append(disclosure);
   guide.append(guideTitle);
   if(editable){
     guide.append(node('p','전국 총예산을 설정한 뒤 지역별로 배정하세요. 준비 중인 지역에도 미리 배정할 수 있습니다. 지역 간 이동은 보내는 지역의 ‘예산 이동’을 누르세요.'));
     if(review)guide.append(node('small','동탄 관리자 페이지에서 저장한 같은 연도 총 클럽비용은 동탄 배정 예산에 반영됩니다.'));
   }else if(review&&year>=thisYear){
     guide.append(node('p','전국 예산 설정과 지역 간 이동은 총회장 계정에서 진행합니다.'));
   }else guide.append(node('p','과거 연도 예산은 조회만 가능합니다.'));
   const totals=section(null);totals.className='metrics national-metrics';
   for(const [label,value] of [['전국 총예산',won(a.limit)],['총 사용액',won(a.support)],['잔여 예산',won(a.limit-a.support)],
       ['미배정 예산',won(a.limit-model.assigned)],['예산 소진율',usageLabel(a.support,a.limit)]]){
     const item=node('div',label),amount=node('strong');amount.append(value);item.append(amount);totals.append(item)
   }
   if(editable){
     const setTotal=btn('총예산 설정',editTotal);
     setTotal.className='budget-total-edit';
     totals.firstElementChild.append(setTotal);
     const unallocated=totals.children[3];
     const drag=btn('지역에 배정',()=>allocateChoice());
     drag.className='unallocated-drag';drag.draggable=free>0;
     drag.disabled=free<=0||!options().length;
     drag.setAttribute('aria-label','미배정 예산을 지역에 배정');
     unallocated.draggable=drag.draggable;
     unallocated.ondragstart=e=>{e.dataTransfer.setData('text/plain','unallocated');e.dataTransfer.effectAllowed='move'};
     unallocated.ondragend=()=>document.querySelectorAll('.budget-drop-active').forEach(el=>el.classList.remove('budget-drop-active'));
     unallocated.append(drag,node('small',free<=0?'총예산을 늘리거나 지역 배정액을 줄이세요.':!options().length?'배정 가능한 지역이 없습니다.':'지역 행에 끌어 놓아도 됩니다.'));
   }else if(review&&year>=thisYear){
     const unallocated=totals.children[3],button=btn('지역에 배정',()=>{});
     button.className='unallocated-drag';button.disabled=true;
     button.setAttribute('aria-label','미배정 예산을 지역에 배정');
     button.title='총회장 계정에서 배정할 수 있습니다.';
     unallocated.append(button,node('small','총회장 계정에서 배정할 수 있습니다.'));
   }
   totals.querySelector('.usage').closest('div').classList.add('total-usage');
   const box=section(null),head=node('div',null,'overview-heading');
   box.className='overview-panel';
   head.append(node('h2',year+'년 지역별 집행 현황'));
   box.append(head);
   const group=scope?shown():editable?model.allAreas:model.areas;
   const rows=group.map(area=>{
     const link=btn(area.name+(r.valid(area.id)?'':' · '+regionStatus[r.catalog[area.id].status]),()=>navigate('analysis',area.id));
     link.className='region-link';link.style.setProperty('--region',report.regionColors[area.id]);
     link.title=area.name+' 지역별 분석';link.setAttribute('aria-label',area.name);
     const title=node('div',null,'area-ident');title.append(link,node('small','클럽 '+fmt(area.rows.length)+'개'));
     return [title,won(area.limit),won(area.allocated),won(transferable(area)),won(area.support),won(area.left),usageLabel(area.support,area.limit),
       fmt(area.count)+'건',fmt(area.visits)+'명',fmt(area.unique)+'명',...(editable?[budgetControls(area)]:[])]
   });
   const grid=table(box,['지역','배정 예산','클럽 배정','이동 가능액','사용액','잔여 예산','소진율','정산 건수','총참여자','실참여자',...(editable?['예산 조정']:[])],rows);
   grid.classList.add('area-summary');
   if(editable)group.forEach((area,i)=>{
     if(!budgetRegion(area.id))return;
     const row=grid.tBodies[0].rows[i];
     row.dataset.status=r.catalog[area.id].status;
     if(free<=0)return;
     row.ondragover=e=>{e.preventDefault();e.dataTransfer.dropEffect='move';row.classList.add('budget-drop-active')};
     row.ondragleave=e=>{if(!row.contains(e.relatedTarget))row.classList.remove('budget-drop-active')};
     row.ondrop=e=>{e.preventDefault();row.classList.remove('budget-drop-active');if(e.dataTransfer.getData('text/plain')==='unallocated')allocate(area)};
   });
   for(const [id,name] of Object.entries(r.names)){
     if(scope||group.some(a=>a.id===id))continue;
     const tr=grid.tBodies[0].insertRow();tr.className='preparing';
     tr.insertCell().append(developer?btn(name,()=>navigate('details',id)):name);
     const cell=tr.insertCell();cell.colSpan=grid.tHead.rows[0].cells.length-1;cell.textContent='운영 준비 중';
   }
   const totalRow=grid.createTFoot().insertRow(),allocated=sum(model.areas,'allocated');
   const label=node('div',null,'area-ident');label.append('전국 배정 합계',node('small','클럽 '+fmt(a.clubs.length)+'개'));
   [label,won(model.assigned),won(allocated),won(model.areas.reduce((total,area)=>total+transferable(area),0)),won(a.support),won(model.assigned-a.support),
     usageLabel(a.support,model.assigned),fmt(a.count)+'건',fmt(a.visits)+'명',fmt(a.unique)+'명'].forEach((v,i)=>{
       const cell=totalRow.insertCell();cell.dataset.label=grid.tHead.rows[0].cells[i].textContent;cell.append(v)
   });
   if(editable)totalRow.insertCell().className='empty-action';
   box.append(node('small','총참여자는 비회원을 포함한 행사별 참석 인원의 합계입니다. 실참여자는 사번으로 중복을 제외하며, 전국 합계에서는 지역 간 중복도 제외합니다.'),
     node('small','이동 가능액은 지역 배정액에서 클럽 배정액과 사용액 중 큰 금액을 뺀 금액입니다. 상단의 전국 잔여 예산에는 미배정 예산이 포함됩니다.'));
   const foot=node('div',null,'overview-links');
   foot.append(btn('전체 지역 비교',()=>navigate('analysis','')));
   if(developer)foot.append(btn('클럽별 현황 보기',()=>navigate('clubs','')));
   box.append(foot);
   budgetHistory()
 }
 function clubList(){
   window.ClubOverview.mount({output,areas:shown(),scope,year,expand:expandPlot,history:c=>navigate('details',c.region,c.id),
     node,btn,table,usageLabel,icon:analysis.icon})
 }
 function officers(){
  if(review){
    const person=model.areas.flatMap(a=>Object.values(a.members)).find(m=>m.uid===model.chairUid);
    const name=model.chairUid?(model.chairName||person?.name||'지정됨 · 이름 미확인'):'미지정';
    section('총회장').append(node('p',name+' · '+(r.enabled?'운영 중':'기능 잠금')));
  }
  const box=section(null);box.className='office-panel';
  const bar=node('div',null,'overview-heading');
  const add=btn('＋ 지역 추가',()=>editRegion());add.id='add-region';add.className='primary';
  bar.append(node('h2','지역 관리'),add);box.append(bar);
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
    const info=r.catalog[a.id];
    const tag=node('span',a.name,'region-name');tag.style.setProperty('--region',info.color);
    const edit=btn('수정',async()=>{
      const current=await get('regionMembers/'+a.id);
      if(box.isConnected)editRegion(a,current||{},chair?name(chair):'')
    });
    edit.setAttribute('aria-label',a.name+' 지역 수정');
    return [tag,node('span',regionStatus[info.status],'region-state '+info.status),chair?name(chair):'미지정',
      admins.join(', ')||'미지정',won(a.limit),edit]
  })).then(rows=>{
    if(!box.isConnected||mode!==r.consoleMode)return;
    directory.replaceChildren();table(directory,['지역','운영 상태','회장','관리자',year+'년 예산','관리'],rows);
    box.append(node('small','운영 중인 지역만 가입 목록에 표시됩니다. 운영을 중지해도 기존 이력과 배정 예산은 보존됩니다.'))
  }).catch(()=>{directory.textContent='운영진을 불러오지 못했습니다. 새로고침해 주세요.'});
  if(review)return;
  box.append(btn('총회장 권한 이관',()=>{
   const people=model.areas.filter(a=>r.valid(a.id)).flatMap(a=>Object.values(a.members).filter(m=>m.uid!==uid).map(m=>[m.uid,a.name+' '+m.name]));
   promptFields('총회장 권한 이관',[['next','후임자',people]],async v=>{
     if(!people.some(([id])=>id===v.next))throw Error('후임자를 선택하세요.');
     if(!confirm('총회장 권한을 즉시 이관합니다. 계속할까요?'))return;
     const key=db.ref('national/transfers').push().key;
     const updates={'nationalControl/uid':v.next,['national/transfers/'+key]:{from:uid,to:v.next,at:Date.now()}};
     r.appendNationalAudit(updates,thisYear,key,'transfer','총회장 권한 이관',[
       ['총회장',parent.AppState.userName,people.find(([id])=>id===v.next)[1]]]);
     await db.ref().update(updates);
     close()
   },'이관하면 현재 계정의 총회장 권한이 즉시 종료됩니다.')
  }))
 }
 const regionEditor=$('region-editor');
 $('region-cancel').onclick=()=>regionEditor.close();
 regionEditor.oncancel=e=>{if(savingArea)e.preventDefault()};
 const normalizeName=value=>value.normalize('NFKC').trim().replace(/\s+/g,' ');
 function editRegion(area,members={},chairName=''){
   if(!r.connected||!r.consoleMode)return fail(Error('지역 설정을 불러오지 못했습니다. 다시 로그인해 주세요.'));
   const id=area?.id||'rg_'+db.ref('regionCatalog/items').push().key;
   const previous=r.catalog[id],baseline=model.version;
   const name=$('region-name'),color=$('region-color'),state=$('region-status'),chair=$('region-chair');
   const submit=$('region-save'),error=$('region-error');
   error.textContent='';
   $('region-title').textContent=area?'지역 수정':'지역 추가';
   name.value=previous?.name||'';
   const palette=['#1967D2','#BD4274','#088795','#AD6321','#7347AD','#407E3B'];
   color.value=previous?.color||palette.find(c=>!Object.values(r.colors).includes(c))||palette[r.viewIds.length%palette.length];
   color.oninput=()=>{$('region-hex').textContent=color.value.toUpperCase()};
   color.oninput();
   state.querySelector('[value=preparing]').disabled=!!previous&&previous.status!=='preparing';
   state.querySelector('[value=stopped]').disabled=!previous||previous.status==='preparing';
   state.value=previous?.status||'preparing';
   const eligible=Object.entries(members).filter(([,m])=>m.uid&&m.name&&m.legacyRole!=='developer')
     .sort(([,a],[,b])=>a.name.localeCompare(b.name,'ko'));
   chair.replaceChildren(new Option(chairName||'미지정',''));
   if(!chairName&&id!=='dongtan')for(const [key,m] of eligible){
     chair.add(new Option(m.name+(m.employeeId?' · '+m.employeeId:''),key))
   }
   state.onchange=()=>{
     chair.disabled=chair.options.length<2||previous?.status!=='active'||state.value!=='active';
     if(chair.disabled)chair.value='';
     $('chair-hint').textContent=chairName?'회장 변경은 현직 회장이 지역 관리자 페이지에서 이관합니다.':
       id==='dongtan'?'동탄은 기존 회원 직책을 적용합니다.':
       chair.disabled?'지역 운영을 시작하고 소속 회원이 가입·로그인하면 첫 회장을 지정할 수 있습니다.':'이 지역에 가입한 회원 중 첫 회장을 한 번 지정할 수 있습니다.';
     const stop=previous?.status==='active'&&state.value==='stopped';
     $('region-effect').textContent=stop?'운영을 중지하면 신규 가입과 정산이 차단됩니다. 기존 이력·회원·예산은 보존되며 다시 시작할 수 있습니다.':
       state.value==='active'?'가입 화면과 지역 선택 목록에 표시됩니다.':'가입 및 정산 목록에는 표시되지 않습니다.';
     $('region-effect').classList.toggle('warning',stop);
     submit.textContent=stop?'운영 중지':area?'변경 저장':'지역 추가'
   };
   state.onchange();
   $('region-form').onsubmit=async e=>{
     e.preventDefault();
     if(savingArea)return;
     const next={name:normalizeName(name.value),color:color.value.toUpperCase(),status:state.value};
     try{
       if(mode!==r.consoleMode||!r.connected||baseline!==r.version)throw Error('지역 설정이 바뀌었습니다. 창을 닫고 최신 목록을 확인하세요.');
       if(!/^[가-힣A-Za-z0-9][가-힣A-Za-z0-9 _()-]{0,23}$/.test(next.name))throw Error('지역명은 한글·영문·숫자로 시작하며 공백, 괄호, 밑줄, 하이픈을 포함해 24자까지 가능합니다.');
       if(r.viewIds.some(k=>k!==id&&normalizeName(r.names[k]).toLowerCase()===next.name.toLowerCase()))throw Error('같은 이름의 지역이 있습니다.');
       if(chair.value&&(chair.disabled||!members[chair.value]))throw Error('지역 회장 후보를 확인하세요.');
       const log={by:uid,at:parent.firebase.database.ServerValue.TIMESTAMP,region:id,previous:previous||null,next,
           action:area?'update':'create',version:baseline+1};
       const updates={'regionCatalog/version':baseline+1,['regionCatalog/items/'+id]:next};
       if(chair.value){
         updates['regionOffices/'+id+'/chair']=chair.value;
         log.chair=chair.value;
       }
       const eventId=db.ref('regionManagementLog').push().key;
       updates['regionManagementLog/'+eventId]=log;
       const changes=[['지역명',previous?.name||'미등록',next.name],['대표 색상',previous?.color.toUpperCase()||'–',next.color],
         ['운영 상태',regionStatus[previous?.status]||'–',regionStatus[next.status]]];
       if(chair.value)changes.push(['최초 회장','미지정',members[chair.value].name]);
       r.appendNationalAudit(updates,year,eventId,'region',next.name+(area?' 지역 수정':' 지역 등록'),changes);
       savingArea=true;submit.disabled=true;$('region-cancel').disabled=true;
       await r.saveRegionChanges(updates);
       scope='';regionEditor.close();await load();
       if(!main.hidden){status.textContent=next.name+' 지역을 '+(area?'수정':'추가')+'했습니다.';status.className='saved'}
     }catch(err){
       if(savingArea)parent.reportSaveFailure?.('지역 설정 저장',err,{notify:false});
       error.textContent=savingArea?'저장하지 못했습니다. 권한과 다른 관리자의 변경 여부를 확인하고 새로고침해 주세요.':err.message;
     }finally{savingArea=false;submit.disabled=false;$('region-cancel').disabled=false}
   };
   regionEditor.showModal();name.focus()
 }
 window.addEventListener('region-catalog-change',()=>{
   if(savingArea)return;
   if(regionEditor.open){$('region-error').textContent='다른 화면에서 지역 정보가 변경되었습니다. 닫고 다시 열어 주세요.'}
   if(dialog.open)dialog.close();
   if(detail.open)detail.close();
   load()
 });
 // 지역 정산 앱의 로그인·자동 저장과 분리해서 조회한다. 요청 확인이나 로그 삭제도 수행하지 않는다.
 function regionDetails(){
   const choices=section(scope?null:'조회할 지역을 선택하세요');
   choices.className='region-choices';
   const bar=node('div',null,'tools');
   for(const area of model.allAreas){
     const choice=btn(area.name,()=>navigate('details',area.id));
     choice.setAttribute('aria-pressed',String(scope===area.id));
     if(scope===area.id)choice.className='primary';
     bar.append(choice);
   }
   choices.append(bar);
   if(!scope)return;
   const [area]=shown();
   choices.append(node('small',area.name+' · '+regionStatus[r.catalog[scope].status]+' · 조회 전용'));
   const clubs=section(area.name+' 클럽 운영 현황');
   const toolbar=node('div',null,'tools'),filter=node('select');
   filter.setAttribute('aria-label','클럽 선택');filter.add(new Option('전체 클럽',''));
   for(const row of area.rows)filter.add(new Option(row.name,row.id));
   if(!area.rows.some(c=>c.id===clubId))clubId='';
   filter.value=clubId;filter.onchange=()=>navigate('details',scope,filter.value);
   toolbar.append(filter,btn('클럽별 현황 보기',()=>navigate('clubs',scope)));clubs.append(toolbar);
   const groups=area.groups.filter(g=>!clubId||g.id===clubId);
   if(!area.groups.length)clubs.append(node('p','등록된 클럽이 없습니다.'));
   else table(clubs,['클럽','운영 상태','배정 예산','사용액','잔여 예산','지원 한도 초과','시설비 전액'],area.rows.filter(c=>!clubId||c.id===clubId).map((c,i)=>{
     const {club}=groups[i];
     return [c.name,club.closed?'운영 종료':'운영 중',won(c.budget),won(c.support),won(c.left),
       club.allowOverLimitSupport?'승인':'미승인',club.allowFacilityFullBudget?'승인':'미승인']
   }));
   const history=section(year+'년 정산 이력');
   const entries=groups.flatMap(g=>g.entries).sort(parent.compareHistoryEntriesNewestFirst);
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
   document.body.classList.toggle('chart-view',nav==='analysis');
   document.body.dataset.page=nav;
   $('expand').hidden=nav!=='analysis';
   if(nav!=='analysis')setExpanded(false);
   const comparison=nav==='compare';
   const years=selectedYears();
   $('base-year').parentElement.hidden=$('swap-years').hidden=$('reset-years').hidden=!comparison;
   $('year-label').textContent=comparison?'비교 연도':'조회 연도';
   $('data-mode').hidden=!comparison&&nav!=='analysis';
   $('example-notice').hidden=!demo;
   $('example-notice').textContent=comparison?'가상 데이터 · '+years.base+'년 → '+years.target+'년':'가상 데이터 · 2026년 예시';
   $('example').setAttribute('aria-pressed',String(demo));
   $('actual').setAttribute('aria-pressed',String(!demo));
   $('year').parentElement.hidden=demo&&!comparison;
   $('reload').hidden=$('report').hidden=demo;
   const first=comparison?2000:Math.min(2026,thisYear);
   const options=demo&&comparison?[2026,2025,2024]:Array.from({length:thisYear+2-first},(_,i)=>thisYear+1-i);
   if(comparison){
     $('base-year').replaceChildren(...options.map(y=>new Option(y+'년',y)));
     $('base-year').value=years.base
   }
   $('year').replaceChildren(...options.map(y=>new Option(y+'년',y)));
   const global=['audit','policies'].includes(nav);
   $('scope').parentElement.hidden=global;
   const list=available();
   if(global||!list.some(a=>a.id===scope))scope='';
   $('scope').replaceChildren(new Option(developerView()?'전체 지역':'전국',''),
     ...(demo?analysis.examples:list).map(a=>new Option(a.name+(demo||r.valid(a.id)||developerView()?'':' · '+regionStatus[r.catalog[a.id].status]),a.id)));
   $('scope').value=demo?demoScope:scope;$('year').value=comparison?years.target:year;
   $('menu').replaceChildren();
   for(const [key,title] of Object.entries(tabs)){
     if(key==='details')$('menu').append(node('span','개발자 전용','dev-label'));
     const button=btn(title,()=>navigate(key));
     button.prepend(analysis.icon(key));
     if(nav===key){button.className='active';button.setAttribute('aria-current','page')}
     $('menu').append(button)
   }
   if(nav==='overview')overview();
   if(comparison)window.YearComparison.compare({
     output,areas:available(),year:years.target,baseYear:years.base,scope:demo?demoScope:scope,demo,charts,get,
     select:id=>{if(demo){demoScope=id;render()}else navigate('compare',id)},
     example:()=>changeSource(true),node,btn,table
   });
   if(nav==='analysis'){
     const summary=demo?analysis.exampleReport(demoScope):currentReport();
     analysis.render({output,summary,expand:expandPlot,charts});
   }
   if(nav==='offices')officers();
   if(nav==='audit'&&canReadAudit())nationalHistory();
   if(nav==='policies')policies();
   if(nav==='reports')window.YearComparison.reports({output,areas:shown(),year,get,node,table,usageLabel});
   if(developer&&nav==='details')regionDetails();
   if(developer&&nav==='clubs')clubList()
 }
 const budgetAreas=()=>model.allAreas.filter(a=>budgetRegion(a.id));
 const options=()=>budgetAreas().map(a=>[a.id,a.name+(r.valid(a.id)?'':' · 준비 중')]);
 function editTotal(){
   const floor=model.assigned;
   promptFields(year+'년 전국 총예산 설정',[['amount','전국 총예산 (원)',model.total]],async v=>{
     const amount=Number(v.amount);
     if(amount<floor)throw Error('이미 지역에 배정한 '+won(floor)+' 이상으로 입력하세요.');
     if(amount===model.account.total)throw Error('현재 전국 총예산과 같습니다.');
     await apply(amount,{},'전국 총예산 설정 '+won(model.total)+' → '+won(amount))
   },'지역 배정 합계 '+won(floor)+' · 차액은 미배정 예산이 됩니다.','budget',v=>{
     const n=Number(v.amount),valid=v.amount!==''&&Number.isSafeInteger(n)&&n>=floor;
     return {lines:[['전국 총예산',model.total,valid?n:null],['미배정 예산',model.total-floor,valid?n-floor:null]],
       error:valid?'':'지역 배정 합계 '+won(floor)+' 이상의 정수를 입력하세요.'}
   })
 }
 function budgetControls(a){
   const tools=node('div',null,'budget-actions');
   if(!editableBudget()||!budgetRegion(a.id))return node('small','운영 중지');
   const add=btn('추가 배정',()=>allocate(a));
   add.disabled=model.assigned>=model.total;
   if(add.disabled)add.title='미배정 예산이 없습니다.';
   const move=btn('예산 이동',()=>{
     promptFields(year+'년 · '+a.name+'에서 이동',[['to','받는 지역',options().filter(([id])=>id!==a.id)],['amount','이동 금액 (원)',0]],async v=>{
       const n=Number(v.amount);if(!Number.isSafeInteger(n)||n<=0||n>transferable(a))throw Error('이동 가능액을 확인하세요.');
       const receiver=budgetAreas().find(b=>b.id===v.to&&b.id!==a.id);
       if(!receiver)throw Error('다른 지역을 선택하세요.');
       await apply(model.total,{[a.id]:a.limit-n,[receiver.id]:receiver.limit+n},a.name+' → '+receiver.name+' '+won(n))
     },'이동 가능액 '+won(transferable(a)),'budget',v=>budgetPreview('transfer',a,v))
   });
   const reason=!transferable(a)?'이동 가능액이 0원입니다.':options().length<2?'받는 지역이 없습니다.':'';
   move.disabled=!!reason;move.title=reason;
   tools.append(add,btn('배정액 입력',()=>setAllocation(a)),move);
   if(reason)tools.append(node('small',reason));
   return tools
 }
 function budgetHistory(){
    const log=section('최근 예산 변경 내역');
    log.className='budget-log';
    const changes=Object.values(model.account.changes||{}).sort((a,b)=>b.at-a.at).slice(0,30);
    log.append(node('small',year+'년 전국 예산 변경을 최근 30건까지 표시합니다. 지역 관리자 페이지에서 변경한 내역은 해당 지역 작업 로그에 남습니다.'));
    if(!changes.length){
      log.append(node('p','이 연도에 저장된 전국 예산 변경 내역이 없습니다.'));
      return
    }
    table(log,['변경 일시','변경 내용','변경 후 전국 총예산','변경 후 지역 예산','작업자'],changes.map(entry=>{
      const areas=Object.entries(entry.changes||{}).map(([id,n])=>(r.names[id]||id)+' '+won(n));
      return [new Date(entry.at).toLocaleString('ko-KR'),entry.summary,entry.total==null?'–':won(entry.total),areas.join(' · ')||'–',entry.role==='developer'?'개발자':'총회장']
    }))
 }
 async function nationalHistory(){
    const box=section('총회장 변경 기록'),filters=node('div',null,'tools'),list=node('div');
    const categories={budget:'예산 조정',region:'지역 관리',rules:'정산 규정',transfer:'권한 이관'};
    const select=node('select'),search=node('input'),count=node('strong');
    select.setAttribute('aria-label','변경 유형');select.add(new Option('모든 변경',''));
    for(const [id,title] of Object.entries(categories))select.add(new Option(title,id));
    search.type='search';search.placeholder='작업자 또는 변경 내용 검색';search.setAttribute('aria-label',search.placeholder);
    filters.append(select,search,count);box.classList.add('chair-log');
    box.append(node('small',year+'년 적용분 · 총회장이 직접 저장한 변경만 표시합니다.'+(review?' 개발자는 조회만 가능합니다.':'')),filters,list);
    list.textContent='변경 기록을 불러오는 중입니다.';
    try{
      const records=await get('nationalAudit/'+year);
      if(!box.isConnected||!canReadAudit())return;
      const items=Object.values(records||{}).sort((a,b)=>b.at-a.at);
      const draw=()=>{
        const q=search.value.trim().toLowerCase();
        const matched=items.filter(e=>(!select.value||select.value===e.kind)&&
          [e.actor,e.summary,...e.changes.flatMap(c=>[c.label,c.from,c.to])].join(' ').toLowerCase().includes(q));
        list.replaceChildren();count.textContent=fmt(matched.length)+'건';
        if(!matched.length)list.append(node('p',items.length?'조건에 맞는 기록이 없습니다.':'이 연도에 기록된 총회장 변경 내역이 없습니다.'));
        for(const item of matched){
          const row=node('details'),title=node('summary');
          title.append(node('span',categories[item.kind]||'이전 기록','log-kind'),node('b',item.summary),node('span',item.actor),
            node('time',new Date(item.at).toLocaleString('ko-KR',{timeZone:'Asia/Seoul',hour12:false})));
          row.append(title);
          table(row,['항목','변경 전','변경 후'],item.changes.map(c=>[c.label,c.from,c.to]));
          list.append(row)
        }
      };
      select.onchange=draw;search.oninput=draw;draw()
    }catch(e){list.textContent='변경 기록을 확인할 수 없습니다. 권한과 연결 상태를 확인하세요.'}
 }
 function allocate(a){
   promptFields(a.name+' 추가 배정',[['amount','배정액 (원)',0]],async v=>{
    const n=Number(v.amount);
    if(!Number.isSafeInteger(n)||n<=0||n>model.total-model.assigned)throw Error('미배정 예산을 확인하세요.');
    await apply(model.total,{[a.id]:a.limit+n},a.name+' 추가 배정 '+won(n))
   },year+'년 미배정 '+won(model.total-model.assigned),'budget',v=>budgetPreview('allocate',a,v))
 }
 function allocateChoice(){
   const choices=options().sort(([a],[b])=>Number(b===scope)-Number(a===scope));
   if(!choices.length){status.textContent='배정 가능한 지역이 없습니다.';return}
   promptFields('미배정 예산 배정',[['to','받는 지역',choices],['amount','배정액 (원)',0]],async v=>{
     const a=budgetAreas().find(x=>x.id===v.to),n=Number(v.amount);
     if(!a||!Number.isSafeInteger(n)||n<=0||n>model.total-model.assigned)throw Error('지역과 미배정 예산을 확인하세요.');
     await apply(model.total,{[a.id]:a.limit+n},a.name+' 추가 배정 '+won(n))
   },year+'년 미배정 '+won(model.total-model.assigned),'budget',v=>budgetPreview('allocate',budgetAreas().find(x=>x.id===v.to),v))
 }
 function setAllocation(a){
   promptFields(a.name+' 배정액 입력',[['amount','변경할 배정 예산 (원)',a.limit]],async v=>{
     const amount=Number(v.amount);
     if(!Number.isSafeInteger(amount)||amount<0)throw Error('배정 예산을 확인하세요.');
     if(amount===a.limit)throw Error('현재 배정 예산과 같습니다.');
     await apply(model.total,{[a.id]:amount},a.name+' 배정 예산 변경 '+won(a.limit)+' → '+won(amount))
   },year+'년 현재 배정 '+won(a.limit)+' · 클럽 배정 '+won(a.allocated)+' · 미배정 '+won(model.total-model.assigned),'budget',v=>budgetPreview('set',a,v))
 }
 function budgetPreview(type,area,values){
   const available=model.total-model.assigned;
   const raw=values.amount,n=raw===''?NaN:Number(raw);
   const target=type==='transfer'?budgetAreas().find(x=>x.id===values.to&&x.id!==area?.id):area;
   let error='';
   if(!target)error='받는 지역을 선택하세요.';
   else if(!Number.isSafeInteger(n)||n<0)error='0원 이상의 정수를 입력하세요.';
   else if(type==='allocate'&&n>available)error='미배정 예산을 초과합니다.';
   else if(type==='transfer'&&n>transferable(area))error='이동 가능액을 초과합니다.';
   else if(type==='set'&&(n<area.allocated||n<area.support))error='클럽 배정액 또는 사용액보다 적게 설정할 수 없습니다.';
   else if(type==='set'&&n-area.limit>available)error='미배정 예산을 초과합니다.';
   const valid=!error,lines=[];
   if(type==='transfer'){
     lines.push([area.name+' 배정 예산',area.limit,valid?area.limit-n:null]);
     if(target)lines.push([target.name+' 배정 예산',target.limit,valid?target.limit+n:null]);
     lines.push(['미배정 예산',available,valid?available:null]);
   }else{
     if(target)lines.push([target.name+' 배정 예산',target.limit,valid?(type==='set'?n:target.limit+n):null]);
     lines.push(['미배정 예산',available,valid?available-(type==='set'?n-area.limit:n):null]);
   }
   return {lines,error}
 }
 function budgetUpdates(total,changes,summary,key=db.ref('national').push().key){
    if(!editableBudget()||model.year!==year||!Number.isSafeInteger(total)||total<0)throw Error('연도와 총예산을 확인하세요.');
    if(Object.keys(changes).some(id=>!budgetRegion(id)))throw Error('지역 운영 상태가 변경되었습니다. 새로고침해 주세요.');
    const prefix='national/years/'+year+'/';
    const updates={[prefix+'total']:total,[prefix+'revision']:(model.account.revision||0)+1};
    let allocated=0,outsideDongtan=0;
    for(const a of model.allAreas){
     const v=changes[a.id]??a.limit;
     if(!Number.isSafeInteger(v)||v<a.allocated||v<a.support)throw Error(a.name+' 지역의 배정액 또는 사용액보다 적습니다.');
     allocated+=v;
     if(a.id!=='dongtan')outsideDongtan+=v;
     if(v===a.limit)continue;
     updates[r.path(a.id,'yearlyClubTotalBudget/'+year)]=v;
     if(year===thisYear)updates[r.path(a.id,'clubTotalBudget')]=v;
     updates[r.path(a.id,'settlementRevision')]=a.revision+1
    }
    if(allocated>total)throw Error('전사 총예산을 초과합니다.');
    updates[prefix+'dongtanLimit']=total-outsideDongtan;
    updates[prefix+'changes/'+key]={summary,by:uid,role:review?'developer':'national',at:parent.firebase.database.ServerValue.TIMESTAMP,total,changes};
    if(review)updates['national/budgetWrite']={year:String(year),event:key};
    return updates
 }
 async function apply(total,changes,summary){
    const key=db.ref('national').push().key;
    const updates=budgetUpdates(total,changes,summary,key);
    const delta=Object.entries(changes).reduce((n,[id,amount])=>n+amount-model.allAreas.find(a=>a.id===id).limit,0);
    const diff=[['전국 총예산',won(model.total),won(total)],
      ['미배정 예산',won(model.total-model.assigned),won(total-model.assigned-delta)]];
    for(const [id,amount] of Object.entries(changes)){
      diff.push([r.names[id]+' 배정액',won(model.allAreas.find(a=>a.id===id).limit),won(amount)])
    }
    r.appendNationalAudit(updates,year,key,'budget',summary,diff);
    savingBudget=true;
    try{
      await db.ref().update(updates);
      await load()
    }catch(error){
      parent.reportSaveFailure?.('전국 예산 저장',error,{notify:false});
      throw Error('저장하지 못했습니다. 새로고침 후 최신 예산과 권한을 확인해 주세요.')
    }finally{savingBudget=false}
 }
 function policies(){
    const box=section(year+'년 전사 공통 정산 규정');
    const rules=parent.AppState.getRulesForYear(year);
    const labels={limit1:'가 한도',limit2:'나 한도',rate2:'나 자부담 비율',limit3:'다 한도',rate3:'다 초과분 비율',deduction4:'라 공제액',facilityLimit:'시설·장비 한도',prizeLimit:'상품비 한도'};
    const fields=Object.entries(labels).map(([k,label])=>[k,label+(k.startsWith('rate')?' (%)':' (원)'),k.startsWith('rate')?Math.round(rules[k]*100):rules[k]]);
    box.classList.add('policy-guide');
    box.append(node('p','행사비를 참석 인원으로 나눈 1인당 금액을 기준으로 해당 구간의 자부담 참고값을 계산합니다.'));
    const list=node('div',null,'policy-steps');
    const entries=[
      ['가',won(rules.limit1)+' 이하','자부담 0원','행사비 전액 지원 기준'],
      ['나',won(rules.limit1)+' 초과 ~ '+won(rules.limit2)+' 이하','인당 행사비 × '+fmt(rules.rate2*100)+'%','인당 행사비 전체에 비율 적용'],
      ['다',won(rules.limit2)+' 초과 ~ '+won(rules.limit3)+' 이하',won(rules.limit2)+' × '+fmt(rules.rate2*100)+'% + 초과분 × '+fmt(rules.rate3*100)+'%','나 구간 기준액과 초과분을 합산'],
      ['라',won(rules.limit3)+' 초과','인당 행사비 − '+won(rules.deduction4),'인당 행사비에서 공제액을 뺌']
    ];
    entries.forEach(([name,range,formula,note])=>{
      const item=node('article',null,'policy-step'),heading=node('div',null,'policy-step-head');
      heading.append(node('b',name,'policy-badge'),node('strong',range));item.append(heading,node('small','인당 자부담 참고값'),node('p',formula,'policy-formula'),node('small',note));list.append(item)
    });
    box.append(list);
    const limits=node('dl',null,'policies policy-limits');
    for(const [key,label,v] of fields){
      const item=node('div');item.dataset.rule=key;
      item.append(node('dt',labels[key]),node('dd',fmt(v)+(key.startsWith('rate')?'%':'원')));limits.append(item)
    }
    const details=node('details',null,'policy-details');details.append(node('summary','설정된 기준값 전체 보기'),limits);box.append(details);
    box.append(node('p','시설·장비 법인카드 한도는 인당 '+won(rules.facilityLimit)+' × 참석 인원입니다. 정산 1건의 시설·장비 항목을 합산합니다. 상품비 한도 '+won(rules.prizeLimit)+'은 클럽별 연간 기준입니다.','policy-note'),
      node('p','위 구간은 행사비 인당 자부담 참고값입니다. 실제 지원금과 자부담은 정산에 입력된 법인카드·개인카드 금액과 최종 수정값으로 결정됩니다.','policy-note'));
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
 function currentReport(){
   const areas=scope?shown():model.areas;
   return report.describe(model,areas,year===thisYear?month:12,scope)
 }
 function exportReport(){
   if(demo)return;
   const a=currentReport();
   const options=[['full','지역별 상세본'],['brief','요약본']];
   if(developer)options.push(['clubs','클럽별 내역 포함 · 개발자 전용']);
   promptFields('연간 결산 PPT',[['detail','보고서 구성',options]],async v=>{
    const includeClubs=v.detail==='clubs'&&r.developer();
    await report.download(currentReport(),v.detail!=='brief',parent.AppState.getRulesForYear(year),includeClubs)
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
 const rateText=n=>n.toLocaleString('ko-KR',{maximumFractionDigits:8})+'%';
 const valueText=(plot,n)=>n==null?'–':plot.pct?rateText(n):fmt(n)+plot.unit;
 function drawPlot(card,plot,large=false){
   const pie=plot.type==='doughnut', horizontal=!!plot.horizontal, monthly=!!plot.monthly;
   const area=node('div',null,'plot'),canvas=node('canvas');
   canvas.setAttribute('role','img');canvas.setAttribute('aria-label',plot.title+' ('+(plot.balances?'%, 원':plot.unit)+')');
   area.append(canvas);card.append(area);
   if(horizontal){area.classList.add('ranking');area.style.setProperty('--count',plot.labels.length)}
   const values=plot.series[0].values;
   const total=pie?values.reduce((s,n)=>s+n,0):0;
   const fontSize=width=>large?17:width>=780?16:width>=440?15:13;
   const axisFont=()=>large?15:window.innerWidth>=1600?14:window.innerWidth<600?12:13;
   const valueLabel=i=>valueText(plot,values[i])+(plot.balances?'   ·   잔여 '+won(plot.balances[i]):'');
   const verticalLabels=width=>(width-68)/plot.labels.length<36;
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
       const {ctx,width}=chart;
       if(!horizontal){
         const narrow=verticalLabels(width);
         chart.options.layout.padding={top:pie?0:plot.comparison?(narrow?156:44):(narrow?84:25)};
         return
       }
       ctx.save();
       ctx.font=axisFont()+'px "Malgun Gothic",sans-serif';
       const left=Math.max(...plot.labels.map(name=>ctx.measureText(name).width))+10;
       ctx.font='700 '+fontSize(width)+'px "Malgun Gothic",sans-serif';
       const right=Math.max(...values.map((n,i)=>ctx.measureText(valueLabel(i)).width))+14;
       ctx.restore();
       chart.options.layout.padding={left:Math.min(left,width*.42),right:Math.min(right,width*(plot.balances ? .68 : .40)),top:1,bottom:1}
     },
     afterDatasetsDraw(chart){
       const {ctx,chartArea:box,width}=chart;
       ctx.save();ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#233455';
       ctx.font='700 '+fontSize(width)+'px "Malgun Gothic",sans-serif';
       const meta=chart.getDatasetMeta(0);
       if(pie){
         const arc=meta.data[0];
         if(arc&&arc.innerRadius>=29)ctx.fillText(won(total),arc.x,arc.y,arc.innerRadius*1.9);
       }else if(horizontal){
         ctx.textAlign='right';
         meta.data.forEach((bar,i)=>{
           ctx.save();
           ctx.font=axisFont()+'px "Malgun Gothic",sans-serif';ctx.fillStyle='#374760';
           ctx.fillText(plot.labels[i],box.left-7,bar.y,box.left-8);
           ctx.restore();
           const risk=values[i]!=null&&(plot.risk||plot.club&&plot.pct);
           ctx.fillStyle=risk?parent.getUsageRiskColor(values[i],true):'#233455';
           ctx.fillText(valueLabel(i),width-1,bar.y,width-box.right-6)
         });
       }else{
         const slot=box.width/plot.labels.length;
         meta.data.forEach((bar,i)=>{
           const bars=plot.series.map((s,j)=>({el:chart.getDatasetMeta(j).data[i],n:s.values[i]}));
           if(bars.every(b=>b.n==null))return;
           const top=Math.min(...bars.filter(b=>b.n!=null).map(b=>b.el.y));
           const narrow=verticalLabels(width);
           const label=(amount,x,y)=>{
             let text=valueText(plot,amount);
             if(plot.unit==='원'&&ctx.measureText(text).width>slot-4)text=compactWon(amount);
             if(narrow){
               ctx.save();ctx.translate(x,y);ctx.rotate(-Math.PI/2);ctx.textAlign='left';
               ctx.fillText(text,0,0,68);ctx.restore()
             }else ctx.fillText(text,x,y,Math.max(1,slot-3))
           };
           if(plot.comparison){
             const x=chart.scales.x.getPixelForTick(i);
             bars.forEach((b,j)=>{
               ctx.fillStyle=j?'#4338b2':'#52647d';
               label(b.n,x,top-12-j*(narrow?72:fontSize(width)+3))
             })
           }else label(bars.reduce((s,b)=>s+b.n,0),bar.x,top-13)
         })
       }
       ctx.restore()
     }
   };
   const axis={beginAtZero:true,stacked:monthly,border:{display:false},grid:{color:'#edf0f6'},
      ticks:{maxTicksLimit:5,precision:plot.pct?1:0,font:{size:axisFont},callback:n=>plot.unit==='원'?compactWon(n):fmt(n)+plot.unit},
      ...(plot.pct?{suggestedMax:100}:{}),...(horizontal?{display:false}:{})};
   const categories={stacked:monthly,border:{display:false},grid:{display:false},
     ticks:{autoSkip:false,maxRotation:0,color:'#374760',font:{size:axisFont},padding:3}};
   return new Chart(canvas,{
     type:plot.trend?'line':pie?'doughnut':'bar',plugins:[dataLabels],
     data:{labels:plot.labels,datasets:plot.series.map(s=>({label:s.name,data:s.values,backgroundColor:s.color,
       ...(plot.trend?{borderColor:s.color,borderWidth:2,pointRadius:3}:pie?{borderWidth:2}:{borderRadius:3,maxBarThickness:large?46:36})}))},
     options:{maintainAspectRatio:false,animation:false,indexAxis:horizontal?'y':'x',cutout:pie?'66%':undefined,
       scales:pie?{}:horizontal?{x:axis,y:{display:false}}:{x:{...categories,offset:true},y:axis},
       onClick:(_,elements)=>{if(elements.length&&plot.select)queueMicrotask(()=>plot.select(elements[0].index))},
       plugins:{legend:{display:!pie&&plot.series.length>1,position:'bottom',onClick:()=>{},
         labels:{boxWidth:14,boxHeight:9,padding:7,font:{size:axisFont},color:'#374760'}},
         tooltip:{callbacks:{label:c=>c.dataset.label+' '+(plot.balances?valueLabel(c.dataIndex):valueText(plot,c.raw))}}}}
   })
 }
 const detail=$('chart-detail');
 let enlarged;
 $('close-chart').onclick=()=>detail.close();
 detail.onclose=()=>{enlarged?.destroy();$('detail-body').replaceChildren()};
 function expandPlot(plot){
   const exampleArea=demo&&analysis.examples.find(a=>a.id===demoScope);
   const title=demo?'가상 데이터 · 2026년 · '+(exampleArea?.name||'전국'):year+'년 · '+(r.names[scope]||'전국');
   $('chart-detail-title').textContent=title+' · '+plot.title;
   const body=$('detail-body');
   detail.showModal();
   if(!plot.club){
     const summary=demo?analysis.exampleReport(demoScope):currentReport();
     enlarged=window.NationalInsights.open(body,plot,summary,{node,btn,table,drawPlot,demo,title:$('chart-detail-title')});
     return
   }
   const openClub=c=>{detail.close();navigate('details',c.region,c.id)};
   if(plot.renderComparison){
     plot.renderComparison(body,openClub);
     enlarged=null
   }else enlarged=drawPlot(body,plot,true);
   body.append(node('small','클럽명을 선택하면 해당 클럽의 정산 이력으로 이동합니다.'));
   table(body,['클럽','정산 건수','총참여자','실참여자','배정 예산','사용액','잔여 예산','소진율'],
     plot.rows.map(c=>[btn(c.label,()=>openClub(c)),
       fmt(c.count)+'건',fmt(c.visits)+'명',fmt(c.unique)+'명',won(c.budget),won(c.support),won(c.left),usageLabel(c.support,c.budget)]))
 }
 function compareYears(base,target){
   const pair=selectedYears();
   // 다른 선택 칸과 같은 연도를 고르면 두 연도를 맞바꾼다.
   if(base===target)[base,target]=[pair.target,pair.base];
   Object.assign(pair,{base,target});
   if(!demo&&year!==target){year=target;load()}else render()
 }
 $('base-year').onchange=()=>compareYears(Number($('base-year').value),selectedYears().target);
 $('swap-years').onclick=()=>compareYears(selectedYears().target,selectedYears().base);
 $('reset-years').onclick=()=>{const end=demo?2026:thisYear;compareYears(end-1,end)};
 $('year').onchange=()=>{
   if(nav==='compare'){compareYears(selectedYears().base,Number($('year').value));return}
   year=Number($('year').value);load()
 };
 $('scope').onchange=()=>{
   if(demo){demoScope=$('scope').value;render()}
   else navigate(nav,$('scope').value)
 };
 function changeSource(example){
   if(!['analysis','compare'].includes(nav)||demo===example)return;
   demo=example;demoScope='';render()
 }
 $('actual').onclick=()=>changeSource(false);
 $('example').onclick=()=>changeSource(true);
 $('report').onclick=exportReport;$('reload').onclick=load;
 window.addEventListener('club-rules-change',()=>{
   if(nav==='policies'&&model&&!main.hidden){output.replaceChildren();policies()}
 });
 await load()
})();
