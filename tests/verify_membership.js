// firebase emulators:start --project demo-club --only auth,database 실행 후 node tests/verify_membership.js
// 고정된 로컬 데모 전용. 실행마다 독립된 테스트 계정과 명부를 사용한다.
'use strict';
const assert = require('node:assert/strict');
const tag = String(Date.now());
const name = 'Demo' + tag;
const id = 'T' + tag;
const db = 'http://127.0.0.1:9000/';
const auth = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:';
async function account(label, verified) {
    const email = label + tag + '@mmm.com';
    const res = await fetch(auth + 'signUp?key=fake', {
        method: 'POST', headers: {Authorization:'Bearer owner','Content-Type':'application/json'},
        body: JSON.stringify({email,password:'demo-only-123',emailVerified:verified,returnSecureToken:true})
    });
    assert.equal(res.status, 200);
    const login = await fetch(auth + 'signInWithPassword?key=fake', {
        method:'POST', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({email,password:'demo-only-123',returnSecureToken:true})
    });
    const {idToken,localId} = await login.json();
    assert.ok(idToken && localId);
    return {email,uid:localId,token:idToken};
}
async function check(token, path, allowed, changes) {
    const query = token === 'owner' ? '' : '&auth=' + encodeURIComponent(token);
    const res = await fetch(db + path + '.json?ns=demo-club-default-rtdb' + query, {
        method: changes ? 'PATCH' : 'GET',
        headers: {'Content-Type':'application/json', ...(token === 'owner' ? {Authorization:'Bearer owner'} : {})},
        body: JSON.stringify(changes)
    });
    assert.equal(res.status, allowed ? 200 : 401, path + ' ' + await res.text());
}
async function main() {
    await check('owner', 'settlements/000000/directory', true, {[name]:{id:'other',ids:['other',id]}});
    const apply = (user, n, slot, ok) => check(user.token,'',ok,{
        ['employeeIndex/'+id]:{uid:user.uid,name:n,slot},
        ['users/'+user.uid]:{name:n,email:user.email,employeeId:id,role:'member',status:'approved',
            homeRegion:'dongtan',migratedFrom:'E'+id,consent:{version:'test',textHash:'test',agreedAt:{'.sv':'timestamp'}}}
    });
    await apply(await account('pending',false),name,'1',false);
    const user = await account('member',true);
    await check(user.token,'globalHistory',false);
    await apply(user,name+'x','1',false);
    await apply(user,name,'0',false);
    await apply(user,name,'1',true);
    await apply(await account('duplicate',true),name,'1',false);
    await check(user.token,'users/E'+id,true,{name,email:user.email,employeeId:id,role:'member',status:'approved',migratedTo:user.uid});
    for (const path of ['globalHistory','clubRegistry','settlements/E'+id,'settlements/000000/directory']) await check(user.token,path,true);
    for (const path of ['users','auditLogs','requests','settlements/another','settlements/another/reportEmail']) await check(user.token,path,false);
    const endpoint = path => db + path + '.json?ns=demo-club-default-rtdb&auth=' + encodeURIComponent(user.token);
    const revision = await (await fetch(endpoint('settlementRevision'))).json() || 0;
    const commit = i => fetch(endpoint(''),{
        method:'PATCH', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({settlementRevision:revision+1,['requests/'+tag+'-'+i]:{test:true}})
    });
    const results = await Promise.all([commit(1),commit(2)]);
    assert.deepEqual(results.map(r=>r.status).sort(),[200,401]);
    const read = async i => (await fetch(db+'requests/'+tag+'-'+i+'.json?ns=demo-club-default-rtdb',{headers:{Authorization:'Bearer owner'}})).json();
    assert.equal((await Promise.all([read(1),read(2)])).filter(Boolean).length,1);
    await check('owner','users/'+user.uid,true,{status:'removed'});
    await check(user.token,'globalHistory',false);
    console.log('회원 가입 및 조회 권한 검증 통과');
}
main().catch(err => { console.error(err); process.exitCode = 1; });
