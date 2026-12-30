// 결산 파일은 버전별로 추가만 한다. 원본 이력이나 현재의 가입 정보를 복원 파일로 덮어쓰지 않는다.
window.RegionArchive = (() => {
    const utf8 = new TextEncoder();
    const bytes = x => utf8.encode(JSON.stringify(x));
    const read = b => JSON.parse(new TextDecoder().decode(b));
    const to64 = b => {
        let s = '';
        for (let n=0;n<b.length;n+=16384) s += String.fromCharCode(...b.subarray(n,n+16384));
        return btoa(s);
    };
    const decode = s => Uint8Array.from(atob(s), c=>c.charCodeAt(0));
    const sha = async b => to64(new Uint8Array(await crypto.subtle.digest('SHA-256',b)));
    async function stream(b,reverse=false) {
        const codec=reverse?new DecompressionStream('gzip'):new CompressionStream('gzip');
        return new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(codec)).arrayBuffer());
    }
    async function cipher(pass,salt) {
        const base=await crypto.subtle.importKey('raw',utf8.encode(pass),'PBKDF2',false,['deriveKey']);
        return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',iterations:600000,salt},base,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
    }
    function summary(bundle) {
        const out={count:0,support:0,self:0,prize:0,allocated:0,prior:0,people:{}};
        for(const group of bundle.groups) {
            out.allocated+=Number(group.club.budget||0);
            out.prior+=Number(group.club.priorUsed||0);
            for(const e of group.entries){
                out.count++;
                out.support+=Number(e.finalSupportAmount||0);
                out.self+=Number(e.totalSelfPay||0);
                out.prize+=Number(getHistoryPrizeCost(e));
                for(const p of Object.values(e.attendees||{})){
                    if(!p?.employeeId)continue;
                    const key='E'+p.employeeId;
                    out.people[key]=(out.people[key]||0)+1;
                }
            }
        }
        out.remaining=bundle.total-out.prior-out.support;
        if(Object.values(out).some(x=>typeof x==='number'&&!Number.isSafeInteger(x)))throw Error('금액을 확인하세요.');
        return out;
    }
    // 연도별 총액이 0원이어도 저장된 값이 우선이다. 다음 연도에는 올해 총액을 대신 쓰지 않는다.
    async function resolveTotal(area,year,annual){
        if(annual!=null)return annual;
        if(year!==new Date().getFullYear()&&year!==2026)return null;
        return (await ClubRegions.ref(area,'clubTotalBudget').once('value')).val();
    }
    async function fetchYear(area,year,overview=false){
        const db=ClubRegions.raw;
        const get=async path=>(await ClubRegions.ref(area,path).once('value')).val();
        const before=(await get('settlementRevision'))||0;
        const [reg,hist,deleted,budget,rules,logs]=await Promise.all([
            get('yearlyClubRegistry/'+year),get('globalHistory'),get('deletedHistoryIds'),
            get('yearlyClubTotalBudget/'+year),db.ref('globalSettings/yearlyRules/'+year).once('value'),
            overview?null:get('auditLogs')
        ]);
        const live=year===new Date().getFullYear();
        const legacy=year===2026;
        const registry=reg||((live||legacy)?await get('clubRegistry'):null)||{};
        const total=await resolveTotal(area,year,budget);
        if(!overview&&total==null)throw Error('해당 연도에 등록된 총예산이 없습니다.');
        const groups=new Map(Object.entries(registry).map(([id,club])=>[id,{id,club,entries:[]}]));
        const seen=new Set();
        for(const [key,entry] of Object.entries(hist||{})){
            if(!entry||typeof entry!=='object'||deleted?.[key]||deleted?.[entry.id])continue;
            const item={...entry,id:entry.id??key};
            if(ClubYearLedger.entryYear(item)!==year)continue;
            if(seen.has(String(item.id)))throw Error('중복 이력 번호가 있어 보관을 중지했습니다.');
            seen.add(String(item.id));
            const id=item.clubId||[...groups.values()].find(g=>g.club.name===item.clubName)?.id||'legacy-'+item.clubName;
            if(!groups.has(id))groups.set(id,{id,club:{name:item.clubName||id,closed:true},entries:[]});
            groups.get(id).entries.push(stripHistoryMedia(item));
        }
        if(before!==((await get('settlementRevision'))||0))throw Error('정산이 변경되어 다시 시도해야 합니다.');
        const bundle={version:1,year,area,revision:before,total:total??0,groups:[...groups.values()],
            rules:rules.val()||AppState.getRulesForYear(year,[...groups.values()].flatMap(g=>g.entries)),
            changes:Object.values(logs||{}).filter(x=>new Date(x.timestamp).getFullYear()===year&&/예산|배정|이동|승인|권한|관리자/.test(x.targetType||x.summary))};
        bundle.summary=summary(bundle);
        // 기준 연도를 바꿔도 첨부가 포함된 전체 이력을 다시 읽지 않는다.
        if(overview){
            bundle.hasBudget=total!=null;
            bundle.otherYears={};
            for(const e of extractValidGlobalHistory(hist,deleted)){
                const y=getHistoryEntryYear(e);
                if(!Number.isInteger(y)||y===year)continue;
                (bundle.otherYears[y]??=[]).push(stripHistoryMedia(e));
            }
        }
        return bundle;
    }
    async function encode(bundle,pass){
        if(pass.length<12)throw Error('백업 암호를 12자 이상 입력하세요.');
        const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));
        const data=await stream(bytes(bundle));
        return bytes({format:'club-archive-v1',salt:to64(salt),iv:to64(iv),body:to64(new Uint8Array(
            await crypto.subtle.encrypt({name:'AES-GCM',iv},await cipher(pass,salt),data)))});
    }
    async function verify(input,pass){
        const f=read(input);
        if(f.format!=='club-archive-v1')throw Error('지원하지 않는 파일입니다.');
        const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:decode(f.iv)},await cipher(pass,decode(f.salt)),decode(f.body));
        const bundle=read(await stream(plain,true));
        if(bundle.version!==1||JSON.stringify(summary(bundle))!==JSON.stringify(bundle.summary))throw Error('복원 집계가 일치하지 않습니다.');
        return bundle;
    }
    async function save(area,year,pass) {
        const b=await fetchYear(area,year);
        const file=await encode(b,pass);
        if(await sha(bytes(await verify(file,pass)))!==await sha(bytes(b)))throw Error('백업 복원 검증 실패');
        const store=ClubRegions.raw.ref('yearlyArchives/'+area+'/'+year).push();
        const {groups,changes,...head}=b;
        const parts={};
        for(const [i,g] of groups.entries()){
            const compressed=await stream(bytes(g));
            if(await sha(await stream(compressed,true))!==await sha(bytes(g)))throw Error('클럽 데이터 압축 검증 실패');
            parts['c'+i]={data:to64(compressed),digest:await sha(compressed)};
        }
        const manifest={...head,clubs:groups.map(g=>g.club.name),at:firebase.database.ServerValue.TIMESTAMP,
            by:AppState.currentPin,digest:await sha(file)};
        const archive={manifest,parts,changes:to64(await stream(bytes(changes)))};
        if(bytes(archive).length>15*1024*1024)throw Error('압축 보관 크기가 15MB를 초과했습니다. 원본을 유지합니다.');
        await ClubRegions.raw.ref().update({
            ['yearlyArchives/'+area+'/'+year+'/'+store.key]:archive,
            ['archiveIndex/'+area+'/'+year+'/'+store.key]:{at:manifest.at,by:manifest.by,digest:manifest.digest}
        });
        const a=document.createElement('a');
        a.href=URL.createObjectURL(new Blob([file],{type:'application/octet-stream'}));
        a.download=year+'_'+area+'_'+store.key+'.clubbackup';a.click();
        setTimeout(()=>URL.revokeObjectURL(a.href),30000);
        return b.summary;
    }
    function open(area,readOnly=false,selectedYear=AppState.getActiveQueryYear()){
        const panel=document.createElement('dialog');panel.className='region-dialog';
        panel.innerHTML='<h2>연도별 보관 · 백업</h2><p>지역 결산을 압축 보관하고 암호화된 파일을 내려받습니다. 기존 자료는 변경하지 않습니다.</p>'+
            '<label>연도<input type="number" min="2000" max="2100" id="archive-year"></label>'+
            '<label>백업 암호 (12자 이상)<input id="archive-pass" type="password" autocomplete="new-password"></label>'+
            '<small>암호는 저장되지 않으며 잊으면 파일을 복원할 수 없습니다.</small>'+
            '<button class="btn-primary" id="archive-save">보관 및 백업 다운로드</button>'+
            '<label>저장한 백업 파일 검증<input type="file" accept=".clubbackup"></label>'+
            '<button class="btn-secondary" id="archive-list">선택한 연도 보관 자료 조회</button>'+
            '<div class="archived-groups"></div><pre aria-live="polite"></pre><button class="btn-secondary" id="archive-close">닫기</button>';
        const q=sel=>panel.querySelector(sel), saveButton=q('#archive-save');
        q('#archive-year').value=selectedYear;
        if(readOnly) {
            panel.dataset.console='true';
            saveButton.remove();
            q('h2').textContent=ClubRegions.names[area]+' 결산 자료 조회';
            q('p').textContent='보관 자료는 연도만 선택해 조회할 수 있습니다. 백업 파일을 검증할 때만 암호를 입력하세요.';
            q('small').remove();
        }
        const show=stats=>{q('pre').textContent=['정산 '+stats.count+'건','지원금 '+formatAmount(stats.support)+'원',
            '자부담 '+formatAmount(stats.self)+'원','상품비 '+formatAmount(stats.prize)+'원','참석자 '+Object.keys(stats.people||{}).length+'명'].join('\n')};
        const run=fn=>async()=>{
            const year=Number(q('#archive-year').value);
            if(!Number.isInteger(year)||year<2000||year>new Date().getFullYear()){q('pre').textContent='연도를 확인해 주세요.';return}
            q('pre').textContent='확인 중…';saveButton.disabled=true;
            try{await fn(year,q('#archive-pass').value)}catch(e){q('pre').textContent='처리 실패 · '+(e.message||'파일과 암호를 확인하세요.');window.reportSaveFailure?.('연도별 보관 검증',e,{notify:false})}
            finally{saveButton.disabled=false}
        };
        if(!readOnly)saveButton.onclick=run(async(y,p)=>{show(await save(area,y,p));q('pre').textContent+='\n원본 대조 완료 · 파일 다운로드 요청됨'});
        q('[type=file]').onchange=run(async(y,p)=>{
            const b=await verify(await q('[type=file]').files[0].arrayBuffer(),p);
            if(b.area!==area||b.year!==y)throw Error('선택한 지역·연도와 다릅니다.');
            show(b.summary);q('pre').textContent+='\n파일 복원 및 집계 검증 완료';
        });
        q('#archive-list').onclick=run(async y=>{
            const node=ClubRegions.raw.ref('yearlyArchives/'+area+'/'+y);
            const snap=await ClubRegions.raw.ref('archiveIndex/'+area+'/'+y).orderByKey().limitToLast(1).once('value');
            const holder=q('.archived-groups');holder.replaceChildren();
            if(!snap.exists()){q('pre').textContent='보관한 자료가 없습니다.';return}
            const stored=node.child(Object.keys(snap.val())[0]);
            const manifest=(await stored.child('manifest').once('value')).val();
            if(!manifest||manifest.digest!==Object.values(snap.val())[0].digest)throw Error('보관 목록과 원본 정보가 다릅니다.');
            show(manifest.summary);
            if(readOnly&&!ClubRegions.developer())return;
            for(const [i,name] of (manifest.clubs||[]).entries()){
                const btn=document.createElement('button');btn.className='btn-secondary';btn.textContent=name;
                btn.onclick=run(async()=>{
                    const part=(await stored.child('parts/c'+i).once('value')).val(),packed=decode(part.data);
                    if(await sha(packed)!==part.digest)throw Error('보관 파일 손상');
                    const g=read(await stream(packed,true));
                    q('pre').textContent=g.club.name+' · '+g.entries.length+'건\n'+g.entries.map(e=>e.settlementDate+'  '+formatAmount(e.finalSupportAmount)+'원  '+e.memberCount+'명  '+Object.values(e.attendees||{}).map(p=>[p.name,p.employeeId].filter(Boolean).join(' ')).join(', ')).join('\n');
                });holder.append(btn);
            }
        });
        q('#archive-close').onclick=()=>panel.close();
        panel.onclose=()=>panel.remove();
        document.body.append(panel);panel.showModal();
    }
    return {open,fetchYear,resolveTotal,encode,verify,summary};
})();
