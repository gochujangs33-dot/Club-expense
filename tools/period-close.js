// 월말·연말 운영 백업. Firebase CLI 프로젝트 계정을 사용하고 원본과 기존 보관본은 수정하지 않는다.
'use strict';
const path=require('node:path');
const {gzipSync,gunzipSync}=require('node:zlib');
const {createHash}=require('node:crypto');
const release=require('../js/region-release');
const project='club-expence',start='2026-12';
const hash=data=>createHash('sha256').update(data).digest('base64');
const kst=ms=>new Date(ms+9*3600000).toISOString().slice(0,10);
const num=x=>{const n=Number(x??0);if(!Number.isSafeInteger(n))throw Error('금액 형식 오류');return n};
function due(now){
  const stop=kst(now-5*60000).slice(0,7),out=[];
  for(let ym=start;ym<stop;){
    const year=Number(ym.slice(0,4)),month=Number(ym.slice(5));
    out.push({year,month,key:'!auto-'+ym});
    if(month===12)out.push({year,month,key:'!auto-'+year+'-year'});
    ym=new Date(Date.UTC(year,month,1)).toISOString().slice(0,7);
  }
  return out
}
function dateOf(e){
  if(/^\d{4}-\d\d-\d\d/.test(e.settlementDate))return e.settlementDate.slice(0,10);
  const t=e.date?new Date(e.date).getTime():Number(e.id);
  if(!Number.isFinite(t))throw Error('정산일 확인 필요');
  return kst(t)
}
function pack(data){
  const original=Buffer.from(JSON.stringify(data)),file=gzipSync(original);
  if(!gunzipSync(file).equals(original))throw Error('압축 검증 실패');
  return {data:file.toString('base64'),digest:hash(file)}
}
function snapshot(area,{year,month,key},source){
  const {registry,total,history,deleted,rules,revision,logs}=source;
  const groups=new Map(Object.entries(registry||{}).map(([id,club])=>[id,{id,club,entries:[]}]));
  const seen=new Set(),summary={count:0,support:0,self:0,prize:0,allocated:0,prior:0,people:{},visits:0};
  const end=Date.UTC(year,month,1)-9*3600000;
  for(const [k,raw] of Object.entries(history||{})){
    if(!raw||typeof raw!=='object'||deleted?.[k]||deleted?.[raw.id])continue;
    const e={...raw,id:raw.id??k},date=dateOf(e);
    if(Number(date.slice(0,4))!==year||Number(date.slice(5,7))>month)continue;
    if(seen.has(String(e.id)))throw Error('중복 정산 번호');
    seen.add(String(e.id));
    const id=e.clubId||[...groups.values()].find(g=>g.club.name===e.clubName)?.id||'legacy-'+e.clubName;
    if(!groups.has(id))groups.set(id,{id,club:{name:e.clubName||id,closed:true},entries:[]});
    delete e.eventPhotos;delete e.eventPhoto;
    const clean=item=>{
      if(!item)return item;
      const copy={...item};
      delete copy.receiptImage;delete copy.corporateReceiptImage;delete copy.personalReceiptImage;
      return copy
    };
    if(Array.isArray(e.expenseItems))e.expenseItems=e.expenseItems.map(clean);
    else if(e.expenseItems)e.expenseItems=Object.fromEntries(Object.entries(e.expenseItems).map(([k,v])=>[k,clean(v)]));
    groups.get(id).entries.push(e);
    summary.count++;summary.support+=num(e.finalSupportAmount);summary.self+=num(e.totalSelfPay);
    const items=Array.isArray(e.expenseItems)?e.expenseItems:[];
    summary.prize+=items.length?items.reduce((s,i)=>s+(i?.category==='PRIZE'?Math.max(0,num(i.amount)):0),0):Math.max(0,num(e.prizeCost));
    const people=Object.values(e.attendees||{}).filter(Boolean);
    summary.visits+=(Number(e.memberCount)>0?num(e.memberCount):people.length)+Math.max(0,num(e.nonMemberCount));
    for(const person of people){
      const emp=String(person.employeeId||'').trim();
      if(emp)summary.people['E'+emp]=(summary.people['E'+emp]||0)+1
    }
  }
  const parts={},clubs=[];
  for(const g of groups.values()){
    summary.allocated+=num(g.club.budget);summary.prior+=num(g.club.priorUsed);
    parts['c'+clubs.length]=pack(g);clubs.push(g.club.name)
  }
  summary.remaining=num(total)-summary.support-summary.prior;
  const changes=pack(Object.values(logs||{}).filter(e=>e.timestamp>=Date.UTC(year,0,1)-9*3600000&&e.timestamp<end&&
    /예산|배정|이동|승인|권한|관리자/.test(e.targetType||e.summary))).data;
  const manifest={version:1,area,year,month,period:key,revision,total:num(total),rules,summary,clubs,by:'auto',at:{'.sv':'timestamp'}};
  manifest.digest=hash(JSON.stringify({manifest,parts,changes}));
  const data={manifest,parts,changes};
  if(Buffer.byteLength(JSON.stringify(data))>15*1024*1024)throw Error('보관 크기 한도 초과');
  return data
}
async function sourceFor(db,base,year,current){
  const get=key=>db.get(base+key),rev=async()=>await get('settlementRevision')??0;
  const revision=await rev();
  const [reg,budget,history,deleted,annualRules,logs]=await Promise.all([
    get('yearlyClubRegistry/'+year),get('yearlyClubTotalBudget/'+year),get('globalHistory'),get('deletedHistoryIds'),
    db.get('globalSettings/yearlyRules/'+year),get('auditLogs')
  ]);
  const fallback=year===current||year===2026;
  const registry=reg??(fallback?await get('clubRegistry'):null);
  const total=budget??(fallback?await get('clubTotalBudget'):null);
  if(total==null&&!registry&&!Object.values(history||{}).some(e=>String(e?.settlementDate||e?.date||'').startsWith(String(year))))return null;
  if(total==null)throw Error('지역 총예산 누락');
  const rules=annualRules??await db.get('globalSettings/rules');
  if(revision!==await rev())throw Error('정산 동시 변경');
  return {registry,total,history,deleted,rules,revision,logs}
}
async function run(db,now=Date.now()){
  const regions={...Object.fromEntries(Object.keys(release.areas).map(id=>[id,{status:'active'}])),...await db.get('regionCatalog/items')};
  const periods=due(now),errors=[];
  const starts=new Map();
  if(periods.length)for(const log of Object.values(await db.get('regionManagementLog')||{})){
    if((log.action==='create'||log.previous?.status==='preparing')&&log.next?.status==='active'&&!Object.hasOwn(release.areas,log.region)){
      starts.set(log.region,Math.min(starts.get(log.region)??Infinity,log.at))
    }
  }
  let created=0;
  for(const [area,config] of Object.entries(regions)){
    if(!['active','stopped'].includes(config.status))continue;
    const base=area==='dongtan'?'':'regionalData/'+area+'/';
    const index=await db.get('archiveIndex/'+area);
    let cached;
    for(const p of periods){
      if(starts.get(area)>=Date.UTC(p.year,p.month,1)-9*3600000)continue;
      if(index?.[p.year]?.[p.key])continue;
      const suffix=area+'/'+p.year+'/'+p.key,archive='yearlyArchives/'+suffix;
      try{
        let m=await db.get(archive+'/manifest');
        if(!m){
          if(cached?.year!==p.year)cached={year:p.year,source:await sourceFor(db,base,p.year,Number(kst(now).slice(0,4)))};
          if(!cached.source)continue;
          const data=snapshot(area,p,cached.source);
          await db.create(archive,data);
          m=await db.get(archive+'/manifest');
          if(m?.digest!==data.manifest.digest)throw Error('보관 대조 실패');
          created++
        }
        if(m.period!==p.key||m.area!==area||m.year!==p.year||!m.digest)throw Error('보관 정보 불일치');
        const s=m.summary;
        await db.create('archiveIndex/'+suffix,{at:m.at,by:'auto',digest:m.digest,total:m.total,
          support:s.support+s.prior,prior:s.prior,count:s.count,visits:s.visits,unique:Object.keys(s.people||{}).length})
      }catch(err){errors.push(suffix+' '+(err.status||'저장 또는 검증 실패'))}
    }
  }
  if(errors.length)throw Error(errors.join(', '));
  return {periods:periods.length,created}
}
async function production(){
  const lib=path.join(process.env.APPDATA,'npm','node_modules','firebase-tools','lib');
  const auth=require(path.join(lib,'auth')),opts={project,nonInteractive:true};
  auth.setActiveAccount(opts,auth.selectAccount(undefined,path.resolve(__dirname,'..')));
  await require(path.join(lib,'requireAuth')).requireAuth(opts);
  const {Client}=require(path.join(lib,'apiv2'));
  const client=new Client({urlPrefix:'https://club-expence-default-rtdb.asia-southeast1.firebasedatabase.app',auth:true});
  return storeFor(client)
}
function storeFor(client){
  return {
    get:async key=>(await client.get('/'+key+'.json')).body,
    create:(key,data)=>{
      if(!/^(yearlyArchives|archiveIndex)\/[\w-]+\/\d{4}\/!auto-\d{4}-(?:\d{2}|year)$/.test(key))throw Error('보관 경로 오류');
      // 조건부 생성에서는 print=silent를 섞을 수 없다.
      return client.put('/'+key+'.json',data,{headers:{'if-match':'null_etag'}})
    }
  }
}
module.exports={run,due,snapshot,storeFor};
if(require.main===module)production().then(db=>run(db)).then(console.log).catch(e=>{
  console.error('마감 백업 실패',e.status||'일정 및 인증 확인 필요');process.exitCode=1
});
