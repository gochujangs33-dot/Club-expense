// v1.7.185 권한 규칙 생성기 — 관리자(회장·개발자·관리자)만 전체 수정, 일반 회원은 정산 업무에 필요한 경로만 쓰기
// 사용: node tools/build-database-rules.js database.rules.json
// database.rules.json 은 이 파일로 만든다 — 규칙을 바꿀 때는 이 파일을 고친 뒤 다시 생성할 것 (JSON 직접 수정 금지)
const fs = require('fs');

// 인증된 회사 계정 (메일 인증 또는 기존 전환 계정)
const V = `(auth != null && auth.token.email != null && auth.token.email.endsWith('@mmm.com') && (auth.token.email_verified == true || root.child('users/' + auth.uid + '/legacyVerified').val() == true))`;
// 이 계정과 연결된 회원 번호 — 기존 회원은 PIN(6자리), 신규 회원은 'E' + 사번 (v1.7.190, 화면에는 E 없이 사번만 표시)
const P = `root.child('users/' + auth.uid + '/migratedFrom').val()`;
// 앱을 쓰는 회원: 회원 번호 기록과 서로 연결된 계정
const M = `(${V} && root.child('users/' + auth.uid + '/status').val() == 'approved' && root.child('users/' + auth.uid + '/migratedFrom').isString() && root.child('users/' + ${P} + '/migratedTo').val() == auth.uid)`;
const R = `root.child('users/' + ${P} + '/role').val()`;
// 관리자: PIN 기록의 권한 기준 (앱 normalizeUserRole / checkHasAdminAccess 와 동일)
const A = `(${M} && (${R} == 'president' || ${R} == 'developer' || ${R} == 'admin' || root.child('users/' + ${P} + '/isAdmin').val() == true || ((${P} == '002531' || ${P} == '003645') && (!root.child('users/' + ${P} + '/role').exists() || (${R} == 'member' && !root.child('users/' + ${P} + '/roleUpdatedAt').exists())))))`;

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

const rules = {
  rules: {
    '.read': A,
    // 관리자는 전체 수정 (회원·권한, 정산 구간·비율, 클럽·예산, 감사 로그 정리 등)
    '.write': A,
    users: {
      $key: {
        '.read': `(auth != null && auth.token.firebase.sign_in_provider == 'anonymous' && $key.matches(/^[0-9]{6}$/) && !data.child('migratedTo').exists()) || (auth != null && auth.uid == $key) || (${V} && root.child('users/' + auth.uid + '/status').val() == 'approved' && $key == ${P} && (!data.exists() || data.child('migratedTo').val() == auth.uid))`,
        '.write': `${MIGRATE_CREATE} || ${SIGNUP_CREATE} || ${EMP_RECORD_CREATE}`,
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
      $empId: {
        '.read': `${V} && (!data.exists() || data.child('uid').val() == auth.uid)`,
        // 삭제는 .validate 가 검사하지 않으므로 소유 조건을 .write 에도 둔다 (남의 사번 기록 삭제·덮어쓰기 금지, 관리자는 루트 규칙으로 정리 가능)
        '.write': `${V} && auth.token.email_verified == true && !data.exists() && newData.exists() && ${MATCH} && newData.parent().parent().child('users/' + auth.uid + '/employeeId').val() == $empId && newData.parent().parent().child('users/' + auth.uid + '/status').val() == 'approved'`,
        '.validate': `newData.hasChildren(['uid', 'name']) && newData.child('uid').val() == auth.uid && (!data.exists() || data.child('uid').val() == auth.uid)`
      }
    },
    clubRegistry: { '.read': M, $clubId: clubNode() },
    yearlyClubRegistry: { '.read': M, $year: { $clubId: clubNode() } },
    clubTotalBudget: { '.read': M },
    yearlyClubTotalBudget: { '.read': M },
    globalSettings: { '.read': M, noteOptions: { '.write': M } },
    globalHistory: { '.read': M, $id: { '.write': M } },
    // 정산·누적 보정의 낙관적 동시성 검사. 관리자에게도 validate가 적용된다.
    settlementRevision: {
      '.read': M, '.write': M,
      '.validate': 'newData.isNumber() && ((!data.exists() && newData.val() == 1) || newData.val() == data.val() + 1)'
    },
    deletedHistoryIds: { '.read': M, $id: { '.write': `${M} && newData.val() == true` } },
    directoryImportedIds: { $id: { '.write': `${M} && newData.exists()` } },
    settlements: {
      $pin: {
        '.read': `${M} && $pin == ${P}`,
        '.write': `(${M} && $pin != '000000' && $pin == ${P}) || (${V} && $pin == auth.uid)`,
        settlementHistory: { '.read': `${M} && $pin != '000000'`, '.write': `${M} && $pin != '000000'` },
        directory: {
          '.read': M,
          '.write': `${M} && $pin != '000000'`,
          $name: {
            // 회원도 인원 추가·이름 수정·삭제 가능 (v1.7.184, 변경은 같은 저장에 감사 로그로 남는다). 명부 전체 덮어쓰기는 관리자만.
            '.write': `${M} && $pin == '000000'`,
            id: { '.read': `auth != null && $pin == '000000'` },
            ids: { '.read': `auth != null && $pin == '000000'` }
          }
        }
      }
    },
    auditLogs: { $id: { '.write': `${V} && !data.exists() && newData.exists()` } },
    requests: { $id: { '.write': `${M} && !data.exists() && newData.exists()` } }
  }
};

const out = process.argv[2];
fs.writeFileSync(out, JSON.stringify(rules, null, 2) + '\n');
console.log('written', out);
