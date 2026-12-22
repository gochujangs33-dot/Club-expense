// 같은 RTDB 연결에서 각 지역의 이력, 정산 중 상태, 예산과 리스너를 분리한다.
// 동탄은 기존 키를 계속 사용한다. 전사원 명부와 계정, 공통 규정은 전사 공용이다.
window.ClubRegions = (() => {
    const initial = Object.fromEntries(Object.entries({...ClubRelease.areas,...ClubRelease.developerAreas})
        .map(([id,name])=>[id,{name,color:ClubRelease.colors[id],status:Object.hasOwn(ClubRelease.areas,id)?'active':'preparing'}]));
    const names=Object.create(null),colors=Object.create(null);
    let catalog=initial,version=0,catalogReady,connected=false,consoleOnly=false;
    let ids=[],reviewIds=[];
    const valid = id => Object.hasOwn(catalog,id)&&catalog[id].status==='active';
    const rootKeys = new Set(['globalHistory', 'deletedHistoryIds', 'clubRegistry', 'yearlyClubRegistry',
        'clubTotalBudget', 'yearlyClubTotalBudget', 'settlementRevision', 'auditLogs', 'requests', 'settlements', 'budgetRequests']);
    const byId = id => document.getElementById(id);
    let db, home, active, member, profile, office = {}, roster = {}, national = false, enabled = false;
    let savingCatalog=false,queuedCatalog;
    let host = null;
    const visits = new Map();
    if (window.parent !== window) {
        try { host = window.parent.ClubRegions?.context(window); } catch (_) { /* 다른 출처는 인증을 공유하지 않음 */ }
    }
    const path = (area, key) => {
        if (!valid(area) && !(consoleMode() && reviewIds.includes(area))) throw Error('운영 중인 지역을 확인해 주세요.');
        if (area === 'dongtan' || !rootKeys.has(key.split('/')[0]) || key.startsWith('settlements/000000/')) return key;
        return 'regionalData/' + area + '/' + key;
    };
    function ref(area, key) { return db.ref(path(area, key)); }
    function mappedUpdates(area, changes) {
        const updates = {};
        for (const [key, value] of Object.entries(changes)) {
            // 지역별 자동 집계가 기존 동탄의 공유 명부 카운트를 갱신하지 않게 한다.
            if (area !== 'dongtan' && key.startsWith('settlements/000000/directory/') && 'settlementRevision' in changes) {
                const [name, field] = key.split('/').slice(3);
                if (name && ['count','counts'].includes(field)) {
                    updates['regionalData/' + area + '/attendance/' + name + '/' + field] = value;
                }
                continue;
            }
            if (area !== 'dongtan' && /^settlements\/[^/]+\/directory$/.test(key)) continue;
            updates[path(area, key)] = value;
        }
        return updates;
    }

    function scoped(area) {
        // 원자적 다중 경로 update를 분할하지 않는다. 같은 연결을 쓰는 다른 창의 리스너도 유지한다.
        const subscriptions = new Map();
        let observedVersion;
        // 지역 예산 편집과 정산 확정도 같은 버전으로 경합을 검사한다.
        ref(area,'settlementRevision').on('value',s=>{observedVersion=s.val()??0});
        function update(changes) {
            let patch=changes;
            if (!('settlementRevision' in changes) && Object.keys(changes).some(k =>
                /^(?:clubRegistry|yearlyClubRegistry|yearlyClubTotalBudget|clubTotalBudget)(?:\/|$)/.test(k))) {
                if(!Number.isSafeInteger(observedVersion))return Promise.reject(Error('지역 예산을 읽는 중입니다. 다시 시도해 주세요.'));
                patch={...changes,settlementRevision:observedVersion+1};
            }
            return db.ref().update(mappedUpdates(area,patch));
        }
        function scopedRef(key = '') {
            if (!key) return {update};
            const raw = ref(area, key);
            if (key !== 'settlements/000000/directory' && !key.startsWith('globalSettings/') && !key.startsWith('users/')) return raw;
            return new Proxy(raw, {
                get(target, prop) {
                    if (prop === 'on') return (type, cb, ...args) => {
                        if (!subscriptions.has(key)) subscriptions.set(key, new Set());
                        subscriptions.get(key).add(cb);
                        return raw.on(type, cb, ...args);
                    };
                    if (prop === 'off') return (type, cb) => {
                        const listeners = subscriptions.get(key);
                        for (const fn of listeners || []) {
                            if (!cb || fn === cb) { raw.off(type, fn); listeners.delete(fn); }
                        }
                    };
                    return typeof target[prop] === 'function' ? target[prop].bind(target) : target[prop];
                }
            });
        }
        return { ref: scopedRef };
    }

    function context(child) {
        for (const [area, visit] of visits) {
            if (visit.frame.contentWindow === child && AppState.isLoggedIn) {
                return { db, auth: firebaseAuth, area, complete: visit.complete,
                    navigate: visitRegion, exit: () => { window.location.reload(); } };
            }
        }
        return null;
    }

    // 인증 토큰·비밀번호를 저장하거나 전달하지 않고, 앱 인스턴스별로 고정된 지역 경로를 사용한다.
    function visitRegion(area, id) {
        if (host) return host.navigate(area, id);
        if (!valid(area)) return;
        const activate = target => {
            const selector = target.document.getElementById('club-name-select');
            const option = id && [...selector.options].find(o => o.dataset.localId === id);
            if (!option && id) { showAlertModal('선택한 클럽이 변경되었습니다. 목록을 다시 확인해 주세요.'); return; }
            visits.forEach(v => { v.frame.hidden = v.frame.contentWindow !== target; });
            document.body.classList.toggle('regional-visit', target !== window);
            if (option && selector.value !== option.value) {
                selector.value = option.value;
                selector.dispatchEvent(new target.Event('change'));
            }
            target.scrollTo(0, 0);
        };
        if (area === home) return activate(window);
        let visit = visits.get(area);
        if (visit?.ready) return activate(visit.frame.contentWindow);
        if (visit) return;
        const frame = document.createElement('iframe');
        frame.className = 'regional-frame';
        frame.title = names[area] + ' 클럽 비용 정산';
        frame.hidden = true;
        const timer = setTimeout(() => pending.complete(false), 30000);
        const pending = { frame, complete(ok) {
            if (visits.get(area)!==pending||pending.ready) return;
            clearTimeout(timer);
            if (!ok) {
                frame.remove(); visits.delete(area);
                showAlertModal('선택 지역에 연결하지 못했습니다. 다시 시도해 주세요.');
                return;
            }
            pending.ready = true;
            activate(frame.contentWindow);
        } };
        visits.set(area, pending);
        frame.src = new URL('./index.html', location.href).href;
        document.body.append(frame);
    }

    function role(data = profile, key = member) {
        if (!data || !key) return 'member';
        const legacy = AppState.normalizeUserRole(data, key);
        if (active !== home) return 'member';
        if (legacy === 'developer') return 'developer';
        if (office.chair === key || (!office.chair && active === 'dongtan' && legacy === 'president')) return 'president';
        if (Object.hasOwn(office.admins || {}, key)) return office.admins[key] === true ? 'admin' : 'member';
        return active === 'dongtan' && legacy === 'admin' ? 'admin' : 'member';
    }
    const chair = () => AppState.userRole === 'president';
    const developer = () => AppState.userRole === 'developer';
    // 조회 범위는 가입·정산 지역과 분리한다. 실제 총회장 여부는 쓰기 권한에만 사용한다.
    const consoleMode = () => !host && AppState.isLoggedIn && member
        ? (national && enabled ? 'national' : developer() ? 'review' : '') : '';
    // 원본 변경과 같은 루트 update에만 포함한다. 조회·내보내기·동일값 저장은 제외한다.
    function appendNationalAudit(updates,year,key,kind,summary,fields,request=null){
        if(consoleMode()!=='national')return;
        const changes=fields.filter(([,from,to])=>from!==to).map(([label,from,to])=>({label,from,to}));
        if(!changes.length)return;
        const event={by:firebaseAuth.currentUser.uid,actor:profile.name,kind,summary,changes,
            at:firebase.database.ServerValue.TIMESTAMP};
        if(request)Object.assign(event,request);
        updates['nationalAudit/'+year+'/'+key]=event;
    }
    const canBudget = () => chair() || (developer() && !enabled && active === 'dongtan');
    const canSetTotal = () => !enabled && (chair() || (developer()&&active==='dongtan'));
    const canSetRules = () => !host && (developer() || (active === 'dongtan' && chair()) || (national && enabled));
    // 동탄의 기존 운영진은 지역 도입 후 아직 로그인하지 않은 경우도 있다.
    // 이름·직책만 표시용으로 합치고 가입 회원 수, 이관 후보, 실제 권한은 변경하지 않는다.
    async function dongtanOfficers(){
        const users=db.ref('users');
        const records=developer() ? (await users.once('value')).val()||{} :
            Object.assign({},...await Promise.all(['president','admin'].map(async role=>
                (await users.orderByChild('role').equalTo(role).once('value')).val())));
        const result={};
        for(const [key,u] of Object.entries(records)){
            if(!u?.name||u.migratedFrom||u.status==='removed'||!/^(?:\d{6}|E[\w-]{1,20})$/.test(key))continue;
            const account=records[u.migratedTo];
            if((account?.homeRegion||u.homeRegion||'dongtan')!=='dongtan'||account?.status==='removed')continue;
            const legacyRole=AppState.normalizeUserRole(u,key);
            if(legacyRole==='admin'||legacyRole==='president')result[key]={name:u.name,legacyRole};
        }
        return result;
    }
    function refreshRole(data) {
        if (data) profile = data;
        const old = AppState.hasAdminAccess;
        AppState.userRole = role();
        AppState.hasAdminAccess = AppState.userRole !== 'member';
        if (old && !AppState.hasAdminAccess) {
            window.__releaseGlobalHistorySync?.();
            if (AppState.isAdminMode) window._forceUserModeOnRevoke?.();
            byId('admin-users-list').replaceChildren();
        }
        if (AppState.isLoggedIn) window._syncHeaderAdminButton?.();
        decorate();
    }

    function regionStorage() {
        if (!active || active === 'dongtan') return window.localStorage;
        const key = name => 'club:' + active + ':' + member + ':' + name;
        return { getItem: k => localStorage.getItem(key(k)), setItem: (k,v) => localStorage.setItem(key(k), v),
            removeItem: k => localStorage.removeItem(key(k)) };
    }

    const catalogs = {};
    const subscriptions=new Map();
    function syncRegionClubs(){
        const menu=byId('club-name-select');
        for(const [area,listener] of subscriptions){
            if(valid(area))continue;
            listener.ref.off('value',listener.cb);
            subscriptions.delete(area);delete catalogs[area];
        }
        for(const [area,visit] of visits){
            if(valid(area))continue;
            if(!visit.frame.hidden)document.body.classList.remove('regional-visit');
            visits.delete(area);visit.frame.remove()
        }
        for(const area of ids){
            if(area===active||subscriptions.has(area))continue;
            const source=ref(area,'clubRegistry');
            const cb=s=>{if(valid(area)){catalogs[area]=s.val()||{};addOtherClubs(menu)}};
            subscriptions.set(area,{ref:source,cb});
            source.on('value',cb,()=>{subscriptions.delete(area);delete catalogs[area];addOtherClubs(menu)})
        }
        addOtherClubs(menu)
    }
    function displayCatalog(data){
        catalog={...initial,...data?.items};
        version=data?.version||0;
        reviewIds=Object.keys(catalog);ids=reviewIds.filter(valid);
        window.dispatchEvent(new Event('region-list-updated'));
        for(const map of [names,colors])for(const id of Object.keys(map))delete map[id];
        for(const [id,info] of Object.entries(catalog)){
            names[id]=info.name;colors[id]=info.color;
        }
        const select=byId('na-new-region'),choice=select.value;
        select.replaceChildren(new Option(ids.length?'소속 지역을 선택하세요':'현재 가입 가능한 지역이 없습니다',''),
            ...ids.map(id=>new Option(names[id],id)));
        select.value=valid(choice)?choice:!choice&&ids.length===1?ids[0]:'';
        if(!member)return;
        const paused=document.querySelector('.region-paused');
        if(paused&&valid(active)){
            paused.querySelector('h2').textContent='소속 지역 운영이 재개되었습니다.';
            paused.querySelector('p').textContent='정산을 계속하려면 다시 로그인해 주세요.';
        }
        if(!valid(active)&&!host&&!consoleOnly){
            lockSettlement();
        }else if(!consoleOnly){
            syncRegionClubs();
            decorate();
        }
        byId('national-console')?.contentWindow?.dispatchEvent(new Event('region-catalog-change'));
    }
    function watchCatalog(){
        if(catalogReady)return catalogReady;
        catalogReady=new Promise(resolve=>{
            if(!firebaseDb){displayCatalog(null);resolve();return}
            firebaseDb.ref('regionCatalog').on('value',s=>{
                connected=true;
                if(savingCatalog)queuedCatalog=s.val();
                else displayCatalog(s.val());
                resolve()
            },err=>{
                connected=false;console.warn('지역 설정 조회 실패',err);
                if(!member)displayCatalog(null);
                resolve()
            });
        });
        return catalogReady
    }
    // Firebase의 로컬 선반영 이벤트로 저장 성공 전에 사용자 화면을 잠그지 않는다.
    async function saveRegionChanges(patch){
        if(!consoleMode()||!connected||savingCatalog)throw Error('지역 관리 권한과 연결 상태를 확인하세요.');
        savingCatalog=true;
        try{await db.ref().update(patch)}
        finally{
            savingCatalog=false;
            if(queuedCatalog!==undefined){
                const next=queuedCatalog;queuedCatalog=undefined;displayCatalog(next)
            }
        }
    }
    function lockSettlement(){
        if(consoleOnly)return;
        consoleOnly=true;
        document.querySelector('main.app-container').inert=true;
        for(const {frame} of visits.values())frame.remove();
        visits.clear();document.body.classList.remove('regional-visit');
        const panel=document.createElement('section');
        panel.className='region-paused';
        panel.append(text('h2','소속 지역 운영이 중지되었습니다.'),text('p','기존 자료는 보존됩니다. 운영 재개 후 다시 로그인해 주세요.'));
        if(consoleMode())panel.append(button('지역 관리',openConsole));
        panel.append(button('로그인 화면으로',()=>window.location.reload()));
        document.body.append(panel)
    }
    // 서버에서 구독을 취소한 시점과 지역 목록 이벤트 도착 순서는 보장되지 않는다.
    async function reportRegionReadFailure(label,error){
        if(active&&/permission_denied/i.test(String(error))){
            if(valid(active))await new Promise(resolve=>{
                const done=()=>{
                    clearTimeout(timer);window.removeEventListener('region-list-updated',done);resolve()
                };
                const timer=setTimeout(done,1500);
                window.addEventListener('region-list-updated',done)
            });
            if(!valid(active)||consoleOnly){
                if(!host)lockSettlement();
                return
            }
        }
        console.error(label,error)
    }
    function addOtherClubs(menu) {
        if (!active) return;
        menu.querySelectorAll('[data-other-region]').forEach(g => g.remove());
        for (const option of menu.options) {
            const match = Object.entries(AppState.clubRegistry).find(([,c])=>c.name===option.value);
            if (match) option.dataset.localId = match[0];
        }
        for (const area of ids.filter(x=>x!==active)) {
            const group = document.createElement('optgroup');
            group.label=names[area]; group.dataset.otherRegion=area;
            for (const [id, c] of Object.entries(catalogs[area] || {})) {
                if (!c?.name) continue;
                const opt = new Option(c.name + ' (' + names[area] + (c.closed?' · 운영 종료':'') + ')', '__regional__' + area + '/' + id);
                opt.dataset.otherId=id;
                group.append(opt);
            }
            if (host && area === home) group.prepend(new Option(names[home]+' 소속 화면 복귀','__home__'));
            if (!group.childElementCount && catalogs[area]) {
                const empty=new Option(names[area]+' · 등록된 클럽 없음','');
                empty.disabled=true;group.append(empty);
            }
            if (group.childElementCount) menu.append(group);
        }
    }

    async function bind(user, account, pin) {
        if (member) {
            if (member !== pin) throw Error('계정이 변경되었습니다. 새로고침해 주세요.');
            return;
        }
        db = host?.db || firebaseDb;
        await watchCatalog();
        home = account.homeRegion || 'dongtan';
        active = host?.area || home;
        if (!valid(home) || !valid(active)) {
            if(host||!Object.hasOwn(catalog,home))throw Error('가입 지역을 확인해 주세요.');
            profile=(await db.ref('users/'+pin).once('value')).val();
            const isDev=profile&&AppState.normalizeUserRole(profile,pin)==='developer';
            enabled=ClubRelease.national&&(await db.ref('nationalControl/enabled').once('value')).val()===true;
            national=enabled&&await db.ref('nationalControl/uid').once('value').then(s=>s.val()===user.uid,()=>false);
            if(!isDev&&!national)throw Error('소속 지역의 운영이 중지되어 있습니다. 운영 재개 후 로그인해 주세요.');
            member=pin;
            Object.assign(AppState,{currentPin:pin,userName:profile.name,isLoggedIn:true,userRole:isDev?'developer':'member'});
            AppState.loadGlobalSettings();
            db.ref('users/'+pin).on('value',s=>{
                if(!s.exists()||isDev!==(AppState.normalizeUserRole(s.val(),pin)==='developer'))window.location.reload()
            },()=>window.location.reload());
            if(national){
                db.ref('nationalControl/uid').on('value',s=>{if(s.val()!==user.uid)window.location.reload()},()=>window.location.reload());
                db.ref('nationalControl/enabled').on('value',s=>{if(!s.val())window.location.reload()});
            }
            lockSettlement();openConsole();
            return;
        }
        const [userSnap, officeSnap, gate] = await Promise.all([
            db.ref('users/'+pin).once('value'), db.ref('regionOffices/'+active).once('value'),
            db.ref('nationalControl/enabled').once('value')
        ]);
        profile = userSnap.val();office = officeSnap.val() || {}; enabled = ClubRelease.national && gate.val() === true;
        if (!profile) throw Error('회원 기록을 찾지 못했습니다.');
        if (!host) {
            const index = db.ref('regionMembers/'+home+'/'+pin);
            const prev = (await index.once('value')).val();
            const employeeId=account.employeeId||profile.employeeId||'';
            if (prev?.uid !== user.uid || prev?.name !== profile.name || prev?.employeeId!==employeeId ||
                prev?.legacyRole!==(profile.role||'member')) {
                await index.set({uid:user.uid,name:profile.name,employeeId,legacyRole:profile.role||'member'});
            }
        }
        member = pin;
        AppState.firebaseDb = firebaseDb = scoped(active);
        AppState.reportEmail = user.email;
        AppState.load();
        if (String(AppState.lastSessionPin)!==pin) {
            Object.assign(AppState,{expenseItems:[],attendees:[],eventPhotos:[],clubId:'',clubName:'',memberCount:0,
                nonMemberCount:0,eventNote:'',settlementHistory:[],lastSessionUpdated:0});
        }
        AppState.reportEmail=user.email;
        db.ref('regionOffices/'+active).on('value',s=>{office=s.val()||{};refreshRole()});
        db.ref('nationalControl/enabled').on('value',s=>{enabled=ClubRelease.national&&s.val()===true;refreshRole()});
        if (!host&&ClubRelease.national) db.ref('nationalControl/uid').on('value',s=>{
            national=s.val()===user.uid;decorate()
        },()=>{national=false;decorate()});
        const menu=byId('club-name-select');
        menu.addEventListener('change',e=>{
            const opt=menu.selectedOptions[0], area=opt?.parentElement?.dataset.otherRegion;
            if (!area) return;
            e.stopImmediatePropagation();
            menu.value=AppState.clubName||'';
            visitRegion(area,opt.dataset.otherId);
        },true);
        syncRegionClubs();
    }

    function ready(){
        refreshRole();
        if(host)byId('header-logout-btn').addEventListener('click',e=>{e.stopImmediatePropagation();host.exit()},true);
        if(active!=='dongtan'){
            ref(active,'settlementRevision').on('value',()=>AppState.recalculateDirectoryCountsFromGlobal());
        }
    }
    const text=(tag,value)=>{const n=document.createElement(tag);n.textContent=value;return n};
    function button(label, handler) {
        const node=text('button',label);
        node.type='button';node.className='btn-secondary';
        node.addEventListener('click',()=>Promise.resolve().then(handler).catch(e=>window.reportSaveFailure?.(label,e)));
        return node;
    }
    let listening=false;
    function adminMembers(){
        const list=byId('admin-users-list');
        if(!AppState.hasAdminAccess)return;
        if(!listening){
            listening=true;
            db.ref('regionMembers/'+active).on('value',s=>{
                roster=s.val()||{}; if(AppState.hasAdminAccess)showRoster();
            },()=>{listening=false;roster={};list.replaceChildren()});
        }
        showRoster();
    }
    async function changeOffice(target, kind){
        const selected=roster[target];
        if (!selected||!chair()||target===member) return;
        const label=kind==='transfer'?'회장 권한 이관':kind==='appoint'?'관리자 지정':'관리자 해제';
        const message=selected.name+'님에게 '+label+'을 진행할까요?'+(kind==='transfer'?'\n즉시 회장 권한을 잃고 일반 회원으로 전환됩니다.':'');
        showConfirmModal(message,async()=>{
            if(!chair()||roster[target]?.uid!==selected.uid)return;
            const root='regionOffices/'+active+'/';
            const changes={[root+'admins/'+target]:kind==='appoint'};
            if(kind==='transfer'){
                changes[root+'chair']=target;
                changes[root+'admins/'+member]=false;
            }
            const audit={};
            AppState.appendAuditUpdate(audit,{action:'UPDATE',targetType:'지역 운영진',targetId:target,targetLabel:selected.name,
                summary:names[active]+' '+label+' · '+AppState.userName+' → '+selected.name});
            try { await db.ref().update({...changes,...mappedUpdates(active,audit)}); }
            catch(err){window.reportSaveFailure?.(label,err)}
        },'확인',label);
    }
    function showRoster(){
        const box=byId('regional-office'), list=byId('admin-users-list');
        if(!box||!AppState.hasAdminAccess)return;
        const localRole=k=>role({role:roster[k]?.legacyRole||'member',roleUpdatedAt:1},k);
        const people=Object.keys(roster).sort((a,b)=>roster[a].name.localeCompare(roster[b].name,'ko'));
        const heading=text('h2','지역 운영진');box.hidden=false;
        box.replaceChildren(heading);
        for (const [kind,label] of [['president','회장'],['admin','관리자']]){
            const n=people.filter(k=>localRole(k)===kind).map(k=>roster[k].name+(k===member?' (접속 중)':''));
            box.append(text('p',label+'　'+(n.join(' · ')||'등록 내역 없음')));
        }
        if(chair()||developer()){
            const bar=document.createElement('div');bar.className='region-tools';
            bar.append(button('연도별 보관 · 백업',()=>RegionArchive.open(active)));
            if(chair()&&enabled)bar.append(button('추가 예산 요청',requestBudget));
            if(developer())bar.append(button('지역 관리',()=>openConsole('offices')));
            box.append(bar);
        }
        // 과거 계정 관리 도구는 개발자 전용. 지역 운영진은 검증된 지역 회원만 표시한다.
        if(developer())return;
        list.replaceChildren();
        for(const k of people){
            const tr=document.createElement('tr'),memberRole=localRole(k);
            tr.append(text('td',roster[k].name),text('td',memberRole==='member'?'일반 회원':'운영진'));
            const controls=document.createElement('td');controls.colSpan=3;controls.className='regional-controls';
            if(chair()&&k!==member&&memberRole!=='developer'){
                controls.append(button(memberRole==='admin'?'관리자 해제':'관리자 지정',()=>changeOffice(k,memberRole==='admin'?'remove':'appoint')),
                    button('회장 이관',()=>changeOffice(k,'transfer')));
            }
            tr.append(controls);list.append(tr);
        }
    }
    async function requestBudget(){
        if(!enabled)return showAlertModal('총회장 기능이 잠겨 있습니다.');
        const amount=Number(prompt('추가 요청액 (원)'));
        if(!Number.isSafeInteger(amount)||amount<1)return;
        const reason=prompt('요청 사유')?.trim();
        if(!reason)return;
        await db.ref('budgetRequests/'+active).push({year:new Date().getFullYear(),amount,reason,at:firebase.database.ServerValue.TIMESTAMP,by:member});
        showAlertModal('추가 예산 요청을 등록했습니다.');
    }
    function decorate(){
        const mode=consoleMode(), nationalBtn=byId('national-open'), frame=byId('national-console');
        if(nationalBtn){
            nationalBtn.hidden=!mode;
            nationalBtn.textContent=mode==='review'?'총회장 · 전체 지역 조회':'총회장 페이지';
        }
        if(frame && (frame.dataset.mode!==mode || frame.dataset.developer!==String(developer()))){
            document.querySelectorAll('.region-dialog[data-console]').forEach(panel=>panel.close());
            frame.remove();
        }
        if(!member||!AppState.isLoggedIn)return;
        const root=document.documentElement,admin=AppState.isAdminMode;
        const title=document.querySelector('.logo-area h1');
        title.removeAttribute('data-i18n');
        title.textContent=t('header.title')+' ('+names[admin?active:home]+')';
        root.classList.toggle('region-read-rules',!canSetRules());
        root.classList.toggle('region-read-total',!canSetTotal());
        root.classList.toggle('region-read-clubs',!canBudget());
        root.classList.toggle('region-no-approval',!chair());
        root.classList.toggle('region-no-system',!developer());
        const summary=document.querySelector('.admin-mode-title');
        summary.removeAttribute('data-i18n');summary.textContent='지역 대시보드';
        byId('club-total-budget-input').readOnly=!canSetTotal();
        document.querySelectorAll('#rules-management-card input').forEach(el=>el.disabled=!canSetRules());
        const label=byId('admin-rules-year-hint');
        if(!canSetRules())label.textContent=AppState.getActiveQueryYear()+'년 전사 공통 규정 · 조회 전용';
        if(!developer()){
            const card=byId('users-management-card'),h=card.querySelector('h2');
            h.removeAttribute('data-i18n');h.textContent='지역 가입 회원';
            card.querySelectorAll('th').forEach((el,i)=>{if(i===2||i===3)el.hidden=true});
        }
        if(admin&&AppState.hasAdminAccess)adminMembers();
        byId('club-list-container').querySelectorAll('.btn-toggle-overlimit,.btn-toggle-facility-full').forEach(b=>b.disabled=!chair());
        byId('club-list-container').querySelectorAll('.btn-add-club-budget,.btn-move-club-budget,.btn-edit-club,.btn-delete-club').forEach(b=>b.disabled=!canBudget());
        const archiveLink=byId('regional-office');
        if(!AppState.hasAdminAccess){archiveLink.replaceChildren();archiveLink.hidden=true}
    }
    function openConsole(view){
        const mode=consoleMode();
        if(!mode||byId('national-console'))return;
        const frame=document.createElement('iframe');
        frame.id='national-console';frame.title='전사 클럽 관리';
        frame.dataset.mode=mode;
        frame.dataset.developer=String(developer());
        frame.src='./national/index.html'+(view==='offices'||consoleOnly?'#offices':'');
        document.body.append(frame)
    }
    function enforce(){
        watchCatalog();
        const selector='.btn-toggle-overlimit,.btn-toggle-facility-full';
        const financial='.btn-add-club-budget,.btn-move-club-budget,.btn-edit-club,.btn-delete-club,.club-chart-color-input,#add-club-btn';
        const allowed=el=>!((el.closest(selector)&&!chair())||(el.closest(financial)&&!canBudget()));
        const guard=e=>{
            if(!member||!(e.target instanceof Element))return;
            if(AppState.clubRegistry[AppState.clubId]?.closed && e.target.closest('#send-email-btn,#expense-form,#finalize-settlement-btn,#edit-mode-done-btn,#history-container .club-usage-delete-button')){
                e.preventDefault();e.stopImmediatePropagation();
                if(e.type==='submit'||e.target.closest('button'))showAlertModal('운영이 종료된 클럽입니다. 이력만 조회할 수 있습니다.');
                return;
            }
            if(e.target.closest('#send-email-btn')&&active!=='dongtan'&&AppState.getClubBudget()<=0
                &&AppState.expenseItems.some(item=>Number(item.corporateAmount)>0)){
                e.preventDefault();e.stopImmediatePropagation();showAlertModal('클럽에 예산이 배정된 후 회사 지원금을 신청해 주세요.');return;
            }
            if(!allowed(e.target)||(e.target.closest('#club-form')&&!canBudget())){
                e.preventDefault();e.stopImmediatePropagation();
            }
        };
        document.addEventListener('click',guard,true);
        document.addEventListener('submit',guard,true);
        const list=byId('club-list-container');
        new MutationObserver(()=>{
            for(const el of list.querySelectorAll(selector+','+financial))el.disabled=!allowed(el);
        }).observe(list,{childList:true});
        const btn=button('총회장 페이지',openConsole);
        btn.id='national-open';btn.hidden=true;
        byId('header-admin-mode-btn').after(btn);
    }
    document.addEventListener('DOMContentLoaded',enforce);
    function canAllocate(id,amount){
        const clubs=AppState.clubRegistry;
        if (!canBudget() && (clubs[id] || amount!==0)) return false;
        const rest=Object.entries(clubs).reduce((n,[k,c])=>n+(id===k?0:(c.budget||0)),0);
        const c=clubs[id];
        if (!Number.isSafeInteger(amount)||amount<(c?.priorUsed||0)+(c?.usedBudget||0)||rest+amount>AppState.clubTotalBudget) {
            showAlertModal('사용액보다 적게 배정하거나 지역 총예산을 초과할 수 없습니다.');
            return false;
        }
        return true;
    }
    return {names,colors,get ids(){return ids},get version(){return version},get catalog(){return catalog},get connected(){return connected},
        get consoleOnly(){return consoleOnly},valid,path,ref,host,context,bind,ready,role,refreshRole,adminMembers,decorate,regionStorage,canAllocate,defaults:()=>({...DefaultRules}),
        addOtherClubs,canBudget,canSetTotal,canSetRules,chair,developer,dongtanOfficers,reportRegionReadFailure,saveRegionChanges,appendNationalAudit,
        get active(){return active},get home(){return home},get raw(){return db},
        get consoleMode(){return consoleMode()},get viewIds(){return consoleMode()?reviewIds:ids},
        get isNational(){return national&&enabled},get enabled(){return enabled}
    };
})();
