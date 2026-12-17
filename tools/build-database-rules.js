// v1.7.185 권한 규칙 생성기 — 관리자(회장·개발자·관리자)만 전체 수정, 일반 회원은 정산 업무에 필요한 경로만 쓰기
// 사용: node tools/build-database-rules.js database.rules.json
// database.rules.json 은 이 파일로 만든다 — 규칙을 바꿀 때는 이 파일을 고친 뒤 다시 생성할 것 (JSON 직접 수정 금지)
const fs = require('fs');
const release = require('../js/region-release');
const publicRegions = Object.keys(release.areas);
const reviewRegions = Object.keys({...release.developerAreas, ...release.areas});
if (!publicRegions.includes('dongtan') || reviewRegions.some(k=>!['dongtan','naju','yeouido'].includes(k))) throw Error('지역 설정 오류');

// 인증된 회사 계정 (메일 인증 또는 기존 전환 계정)
const V = `(auth != null && auth.token.email != null && auth.token.email.endsWith('@mmm.com') && (auth.token.email_verified == true || root.child('users/' + auth.uid + '/legacyVerified').val() == true))`;
// 이 계정과 연결된 회원 번호 — 기존 회원은 PIN(6자리), 신규 회원은 'E' + 사번 (v1.7.190, 화면에는 E 없이 사번만 표시)
const P = `root.child('users/' + auth.uid + '/migratedFrom').val()`;
// 앱을 쓰는 회원: 회원 번호 기록과 서로 연결된 계정
const M = `(${V} && root.child('users/' + auth.uid + '/status').val() == 'approved' && root.child('users/' + auth.uid + '/migratedFrom').isString() && root.child('users/' + ${P} + '/migratedTo').val() == auth.uid)`;
const R = `root.child('users/' + ${P} + '/role').val()`;
// 개인정보 수집·이용 동의 기록 필수 (v1.7.191): 동의서 버전 + 문구 지문 + 서버 시각(now) — 브라우저 시계로 시각을 꾸밀 수 없다
const CONSENT_OK = `(newData.child('consent/version').isString() && newData.child('consent/textHash').isString() && newData.child('consent/agreedAt').val() == now)`;
// 기존 PIN 계정 전환: 메일 인증 후 PIN 기록 메일과 같은 계정만 1회 생성
const MIGRATE_CREATE = `(auth != null && auth.uid == $key && !data.exists() && auth.token.email_verified == true && auth.token.email != null && auth.token.email.endsWith('@mmm.com') && newData.child('migratedFrom').exists() && newData.child('legacyVerified').val() == true && newData.child('status').val() == 'approved' && newData.child('email').val() == auth.token.email && root.child('users/' + newData.child('migratedFrom').val() + '/email').val() == auth.token.email && !root.child('users/' + newData.child('migratedFrom').val() + '/migratedTo').exists() && (newData.child('role').val() == 'member' || newData.child('role').val() == root.child('users/' + newData.child('migratedFrom').val() + '/role').val() || (newData.child('migratedFrom').val() == '003645' && newData.child('role').val() == 'president') || (newData.child('migratedFrom').val() == '002531' && newData.child('role').val() == 'developer') || (newData.child('migratedFrom').val() == '003928' && newData.child('role').val() == 'admin')) && !newData.child('isAdmin').exists() && ${CONSENT_OK})`;
// 사번 형식 (앱 new-auth.js EMPID_RE 와 동일)
const EMPID_OK = (v) => `(${v}.isString() && ${v}.val().matches(/^[A-Za-z0-9-]{1,20}$/))`;
// 이 계정이 가입 때 점유한 사번인지 (employeeIndex/{사번}.uid == 본인)
const OWNS_EMPID = (v) => `(${EMPID_OK(v)} && root.child('employeeIndex/' + ${v}.val() + '/uid').val() == auth.uid)`;
// 단일 사번 또는 동명이인 ids의 해당 키를 서버의 현재 공유 명부와 비교한다.
const directoryEntry = "root.child('settlements/000000/directory').child(newData.child('name').val())";
const slot = "newData.child('slot')";
const MATCH = `(newData.child('name').isString() && newData.child('name').val().matches(/^[^.#$\\[\\]\\/]+$/) && (${directoryEntry}.child('id').val() == $empId || (${slot}.isString() && ${slot}.val().matches(/^[A-Za-z0-9_-]+$/) && ${directoryEntry}.child('ids').child(${slot}.val()).val() == $empId)))`;
const NEXT_INDEX = "newData.parent().parent().child('employeeIndex').child(newData.child('employeeId').val())";
// 신규 가입: 메일 인증 후 일반 회원으로 1회 생성.
// v1.7.190: 회원 번호를 사번 기록(users/E{사번})과 연결할 수 있다 — migratedFrom 은 'E' + 본인이 점유한 사번만 허용
// v1.7.193: 관리자가 삭제한 계정(status removed)은 [신규 가입]으로 다시 가입할 수 있다 (새 동의 기록 필수). 로그인만으로는 되살아나지 않는다.
const SIGNUP_CREATE = `(auth != null && auth.uid == $key && (!data.exists() || data.child('status').val() == 'removed') && auth.token.email_verified == true && auth.token.email != null && auth.token.email.endsWith('@mmm.com') && newData.child('email').val() == auth.token.email && newData.child('role').val() == 'member' && newData.child('status').val() == 'approved' && !newData.child('isAdmin').exists() && !newData.child('legacyVerified').exists() && ${EMPID_OK("newData.child('employeeId')")} && ${NEXT_INDEX}.child('uid').val() == auth.uid && ${NEXT_INDEX}.child('name').val() == newData.child('name').val() && newData.child('migratedFrom').val() == 'E' + newData.child('employeeId').val() && ${CONSENT_OK})`;
// 신규 회원의 사번 회원 기록 users/E{사번}: 본인 계정이 그 사번을 점유했고, 계정 기록이 이미 이 키를 가리킬 때 1회 생성 (일반 회원만)
// 관리자가 회원을 삭제하면 계정 기록 status 가 'removed' 가 되어, [신규 가입]으로 다시 가입하기 전에는 만들 수 없다 (v1.7.192~193)
const EMP_RECORD_CREATE = `(auth != null && !data.exists() && $key.beginsWith('E') && root.child('users/' + auth.uid + '/status').val() == 'approved' && auth.token.email_verified == true && auth.token.email != null && auth.token.email.endsWith('@mmm.com') && ${OWNS_EMPID("newData.child('employeeId')")} && $key == 'E' + newData.child('employeeId').val() && root.child('users/' + auth.uid + '/migratedFrom').val() == $key && newData.child('migratedTo').val() == auth.uid && newData.child('name').val() == root.child('users/' + auth.uid + '/name').val() && newData.child('email').val() == auth.token.email && newData.child('role').val() == 'member' && newData.child('status').val() == 'approved' && !newData.child('isAdmin').exists() && !newData.child('legacyVerified').exists() && !newData.child('migratedFrom').exists())`;
// v1.7.189 이전에 가입한 신규 회원(계정 기록에 migratedFrom 없음)이 다음 로그인 때 사번 기록과 연결
const EMP_LINK_EXISTING = `(auth != null && auth.uid == $key && !data.exists() && auth.token.email_verified == true && root.child('users/' + $key + '/status').val() == 'approved' && !root.child('users/' + $key + '/legacyVerified').exists() && ${OWNS_EMPID("root.child('users/' + $key + '/employeeId')")} && newData.val() == 'E' + root.child('users/' + $key + '/employeeId').val())`;
const OWN_PIN = `(${M} && $key == ${P})`;

// 클럽 항목: 회원은 정산에 필요한 값만 (예산 0원 새 클럽 등록, 사용액 누적, 1회 승인 해제, 정회원 명단)
const NEW_CLUB_BY_MEMBER = `(${M} && !data.exists() && newData.child('budget').val() == 0 && (!newData.child('priorUsed').exists() || newData.child('priorUsed').val() == 0) && (!newData.child('usedBudget').exists() || newData.child('usedBudget').val() == 0) && newData.child('allowOverLimitSupport').val() != true && newData.child('allowFacilityFullBudget').val() != true)`;
const clubNode = () => ({
  '.write': NEW_CLUB_BY_MEMBER,
  usedBudget: { '.write': M, '.validate': 'newData.isNumber()' },
  prizeUsed: { '.write': M, '.validate': 'newData.isNumber()' },
  allowOverLimitSupport: { '.write': `${M} && newData.val() == false` },
  allowFacilityFullBudget: { '.write': `${M} && newData.val() == false` },
  regularMembers: { '.write': M }
});

// 본부 사용 여부는 앱에서 쓸 수 없는 서버 운영 설정이다. 누락된 상태는 항상 잠금이다.
const open = release.national ? "root.child('nationalControl/enabled').val() == true" : "false";
const national = `(${M} && ${open} && auth.uid == root.child('nationalControl/uid').val())`;
const dev = `(${M} && (${R} == 'developer' || (${P} == '002531' && !root.child('users/002531/roleUpdatedAt').exists())))`;
const nationalViewer = `(${national} || ${dev})`;
const D = "'dongtan'";
const areaOK = (r, regions=publicRegions) => '('+regions.map(id=>r+" == '"+id+"'").join(' || ')+')';
const reviewArea = `(${areaOK('$region', reviewRegions)} && ${dev})`;
const belongs = (uid, r) => {
  const field = `root.child('users').child(${uid}).child('homeRegion')`;
  return `(${field}.val() == ${r} || (!${field}.exists() && ${r} == 'dongtan'))`;
};
const chair = r => {
  const k = `root.child('regionOffices').child(${r}).child('chair')`;
  return `(${M} && ${areaOK(r)} && ${belongs('auth.uid',r)} && (${k}.val() == ${P} || (!${k}.exists() && ${r} == 'dongtan' && (${R} == 'president' || (${P} == '003645' && !root.child('users/003645/roleUpdatedAt').exists())))))`;
};
const admin = r => {
  const k=`root.child('regionOffices').child(${r}).child('admins').child(${P})`;
  return `(${chair(r)} || (${M} && ${belongs('auth.uid',r)} && (${k}.val() == true || (${r} == 'dongtan' && (!${k}.exists()) && (${R} == 'admin' || ${R} == 'developer' || ${P} == '002531')))))`;
};
const grant = r => `(${chair(r)} || (!(${open}) && ${dev} && ${r} == 'dongtan'))`;
const total = r => `(${national} || (!(${open}) && (${chair(r)} || ${dev})))`;
// 공통 규정은 총회장 운영 여부와 무관하게 동탄 회장과 개발자도 같은 경로에 저장한다.
const policy = `(${national} || ${chair(D)} || ${dev})`;
const keyValid = key => {
  const uid=`root.child('regionMembers').child($region).child(${key}).child('uid').val()`;
  return `(root.child('users').child(${key}).child('migratedTo').isString() && root.child('users').child(${key}).child('migratedTo').val() == ${uid} && root.child('users').child(${uid}).child('migratedFrom').val() == ${key} && root.child('users').child(${uid}).child('status').val() == 'approved' && ${belongs(uid,'$region')})`;
};
const regionOffice={
  '.read': `(${M} && ${areaOK('$region')}) || ${reviewArea}`,
  chair:{
    '.write': `${areaOK('$region')} && (${chair('$region')} || (!data.exists() && $region!='dongtan' && ${dev})) && newData.isString() && ${keyValid('newData.val()')}`,
    '.validate':"newData.isString()"
  },
  admins:{$key:{
    '.write': `${chair('$region')} && newData.isBoolean() && (newData.val() == false || (${keyValid('$key')} && $key != ${P} && newData.parent().parent().child('chair').val() != $key))`
  }}
};
const clubsFor = r => ({
  '.read':M,
  $clubId: {
    ...clubNode(),
    '.write':`(${grant(r)} || ${NEW_CLUB_BY_MEMBER})`,
    budget:{'.validate': 'newData.isNumber() && newData.val() >= 0'},
    allowOverLimitSupport:{'.write':`${M} && newData.val() == false`, '.validate':`newData.isBoolean() && (newData.val()==false || data.val()==true || ${chair(r)})`},
    allowFacilityFullBudget:{'.write':`${M} && newData.val() == false`, '.validate':`newData.isBoolean() && (newData.val()==false || data.val()==true || ${chair(r)})`}
  }
});
function section(r) {
  const clubs=clubsFor(r), manage=admin(r);
  const registry=r===D?"root.child('clubRegistry')":`root.child('regionalData').child(${r}).child('clubRegistry')`;
  const activeRecord=s=>`(!${s}.child('clubId').isString() || ${s}.child('clubId').val()=='' || ${registry}.child(${s}.child('clubId').val()).child('closed').val()!=true)`;
  return {
    clubRegistry: clubs,
    yearlyClubRegistry:{'.read':M,$year:{'.write':grant(r),$clubId:clubs.$clubId}},
    clubTotalBudget:{'.read':M,'.write':total(r),'.validate':'newData.isNumber() && newData.val() >= 0'},
    yearlyClubTotalBudget:{'.read':M, $year:{'.write':total(r),'.validate':'newData.isNumber() && newData.val() >= 0'}},
    globalHistory:{'.read':M,$id:{'.write':`${M} && ${activeRecord('data')} && ${activeRecord('newData')}`}},
    settlementRevision:{
      '.read': M, '.write': M,
      '.validate': 'newData.isNumber() && ((!data.exists() && newData.val() == 1) || newData.val() == data.val() + 1)'
    },
    deletedHistoryIds:{'.read':M,$id:{'.write':`${M} && newData.val()==true`}},
    auditLogs:{'.read':`${manage} || ${dev}`,'.write':dev,$id:{'.write':`${V} && !data.exists() && newData.exists()`}},
    requests:{'.read':`${manage} || ${dev}`,$id:{'.write':`${manage} || (${M} && !data.exists() && newData.exists())`}}
  };
}
function sessions(dongtan) {
  const node={
    '.read':`${M} && $pin == ${P}`,
    '.write':`(${M} && $pin != '000000' && $pin == ${P}) || (${V} && $pin == auth.uid) || (${dev} && $pin != '000000')`,
    settlementHistory:{'.read':`${M} && $pin != '000000'`,'.write':`${M} && $pin != '000000'`},
    directory:{'.read':M}
  };
  if (dongtan) {
    node.directory['.write']=`${M} && $pin != '000000'`;
    node.directory.$name={
      '.write':`${M} && $pin == '000000'`,
      id:{'.read':"auth != null && $pin == '000000'"},
      ids:{'.read':"auth != null && $pin == '000000'"}
    };
  }
  return {$pin:node};
}
const rules = {
  rules: {
    '.read':false,'.write':false,
    nationalControl:{
      enabled:{'.read':M,'.write':false},
      uid:{'.read':nationalViewer,'.write':`${national} && newData.isString() && root.child('users').child(newData.val()).child('status').val() == 'approved'`}
    },
    national:{'.read':nationalViewer,'.write':national,
      years:{$year:{revision:{'.validate':'newData.isNumber() && newData.val() == (data.exists() ? data.val()+1 : 1)'},
        total:{'.validate':'newData.isNumber() && newData.val() >= 0'}}}
    },
    regionOffices:{$region:regionOffice},
    regionMembers:{$region:{
      '.read':`(${areaOK('$region')} && (${admin('$region')} || ${national})) || ${reviewArea}`,
      $key:{
        '.read':`${M} && ${areaOK('$region')} && $key == ${P}`,
        '.write':`${areaOK('$region')} && ((${M} && $key == ${P} && ${belongs('auth.uid','$region')} && newData.exists()) || (${dev} && !newData.exists()))`,
        '.validate':`newData.child('uid').val() == auth.uid && newData.child('name').val() == root.child('users').child(${P}).child('name').val() && (newData.child('employeeId').val()=='' || newData.child('employeeId').val()==root.child('users').child(auth.uid).child('employeeId').val() || newData.child('employeeId').val()==root.child('users').child(${P}).child('employeeId').val()) && (newData.child('legacyRole').val() == 'member' || newData.child('legacyRole').val() == ${R})`
      }
    }},
    budgetRequests:{$region:{
      '.read':`${national} || ${chair('$region')} || ${reviewArea}`,
      $id:{result:{'.validate':'!data.exists() && newData.child(\'amount\').isNumber()'},'.write':`${national} || (${open} && ${chair('$region')} && !data.exists() && newData.child('by').val()==${P} && newData.child('amount').isNumber() && newData.child('amount').val()>0)`}
    }},
    yearlyArchives:{$region:{
      '.read':`(${areaOK('$region')} && (${admin('$region')} || ${national})) || ${reviewArea}`,
      $year:{$version:{'.write':`${areaOK('$region')} && (${chair('$region')} || ${dev}) && !data.exists() && newData.exists()`}}
    }},
    ...section(D),settlements:sessions(true),
    regionalData:Object.fromEntries(publicRegions.filter(id=>id!=='dongtan').map(id=>[id,{
      ...section("'"+id+"'"),settlements:sessions(false),attendance:{'.read':M,'$name':{'.write':M}}
    }])),
    globalSettings:{
      '.read':M,
      rules:{'.write':policy},yearlyRules:{'.write':policy},noteOptions:{'.write':M},
      emailWebhookUrl:{'.write':dev}
    },
    directoryImportedIds:{$id:{'.write':`${M} && newData.exists()`}},
    users: {
      // 별도 개방된 총회장은 동탄 기존 직책 조회만 허용하며 전체 회원 목록은 개발자 전용이다.
      '.indexOn':['role'],
      '.read':`${dev} || (${national} && query.orderByChild == 'role' && (query.equalTo == 'president' || query.equalTo == 'admin'))`,'.write':dev,
      $key: {
        '.read': `(auth != null && auth.token.firebase.sign_in_provider == 'anonymous' && $key.matches(/^[0-9]{6}$/) && !data.child('migratedTo').exists()) || (auth != null && auth.uid == $key) || (${V} && root.child('users/' + auth.uid + '/status').val() == 'approved' && $key == ${P} && (!data.exists() || data.child('migratedTo').val() == auth.uid))`,
        '.write': `${MIGRATE_CREATE} || (${SIGNUP_CREATE} && ${areaOK("newData.child('homeRegion').val()")}) || ${EMP_RECORD_CREATE}`,
        migratedFrom: { '.write': EMP_LINK_EXISTING },
        migratedTo: { '.write': `auth != null && auth.token.email_verified == true && !data.exists() && newData.val() == auth.uid && root.child('users/' + auth.uid + '/migratedFrom').val() == $key && root.child('users/' + $key + '/email').val() == auth.token.email` },
        lastLoginAt: { '.write': OWN_PIN },
        lastClubName: { '.write': OWN_PIN },
        email: { '.write': OWN_PIN },
        role: { '.write': `${OWN_PIN} && newData.val() == 'member'` },
        isAdmin: { '.write': `${OWN_PIN} && newData.val() == false` }
      }
    },
    employeeIndex: {
      '.read':dev,'.write':dev,
      $empId: {
        '.read': `${V} && (!data.exists() || data.child('uid').val() == auth.uid)`,
        // 삭제는 .validate 가 검사하지 않으므로 소유 조건을 .write 에도 둔다 (남의 사번 기록 삭제·덮어쓰기 금지, 관리자는 루트 규칙으로 정리 가능)
        '.write': `${V} && auth.token.email_verified == true && !data.exists() && newData.exists() && ${MATCH} && newData.parent().parent().child('users/' + auth.uid + '/employeeId').val() == $empId && newData.parent().parent().child('users/' + auth.uid + '/status').val() == 'approved'`,
        '.validate': `newData.hasChildren(['uid', 'name']) && newData.child('uid').val() == auth.uid && (!data.exists() || data.child('uid').val() == auth.uid)`
      }
    },
  }
};

rules.rules.archiveIndex=rules.rules.yearlyArchives;
// 미공개 지역은 운영 자료만 조회한다. 개인 초안과 쓰기 규칙을 포함하는 section()은 사용하지 않는다.
for (const id of reviewRegions.filter(id=>!publicRegions.includes(id))) {
  const keys=['clubRegistry','yearlyClubRegistry','clubTotalBudget','yearlyClubTotalBudget',
    'globalHistory','deletedHistoryIds','settlementRevision','auditLogs','requests','attendance'];
  rules.rules.regionalData[id]=Object.fromEntries(keys.map(key=>[key,{'.read':dev}]));
}
if (!Object.keys(rules.rules.regionalData).length)delete rules.rules.regionalData;
const out = process.argv[2];
fs.writeFileSync(out, JSON.stringify(rules, null, 2) + '\n');
console.log('written', out);
