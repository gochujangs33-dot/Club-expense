// v1.7.185 권한 규칙 생성기 — 관리자(회장·개발자·관리자)만 전체 수정, 일반 회원은 정산 업무에 필요한 경로만 쓰기
// 사용: node tools/build-database-rules.js database.rules.json
// database.rules.json 은 이 파일로 만든다 — 규칙을 바꿀 때는 이 파일을 고친 뒤 다시 생성할 것 (JSON 직접 수정 금지)
const fs = require('fs');

// 인증된 회사 계정 (메일 인증 또는 기존 전환 계정)
const V = `(auth != null && auth.token.email != null && auth.token.email.endsWith('@mmm.com') && (auth.token.email_verified == true || root.child('users/' + auth.uid + '/legacyVerified').val() == true))`;
// 이 계정과 연결된 PIN
const P = `root.child('users/' + auth.uid + '/migratedFrom').val()`;
// 앱을 쓰는 회원: PIN 기록과 서로 연결된 계정
const M = `(${V} && root.child('users/' + auth.uid + '/migratedFrom').isString() && root.child('users/' + ${P} + '/migratedTo').val() == auth.uid)`;
const R = `root.child('users/' + ${P} + '/role').val()`;
// 관리자: PIN 기록의 권한 기준 (앱 normalizeUserRole / checkHasAdminAccess 와 동일)
const A = `(${M} && (${R} == 'president' || ${R} == 'developer' || ${R} == 'admin' || root.child('users/' + ${P} + '/isAdmin').val() == true || ((${P} == '002531' || ${P} == '003645') && (!root.child('users/' + ${P} + '/role').exists() || (${R} == 'member' && !root.child('users/' + ${P} + '/roleUpdatedAt').exists())))))`;

// 기존 PIN 계정 전환: 메일 인증 후 PIN 기록 메일과 같은 계정만 1회 생성
const MIGRATE_CREATE = `(auth != null && auth.uid == $key && !data.exists() && auth.token.email_verified == true && auth.token.email != null && auth.token.email.endsWith('@mmm.com') && newData.child('migratedFrom').exists() && newData.child('legacyVerified').val() == true && newData.child('status').val() == 'approved' && newData.child('email').val() == auth.token.email && root.child('users/' + newData.child('migratedFrom').val() + '/email').val() == auth.token.email && !root.child('users/' + newData.child('migratedFrom').val() + '/migratedTo').exists() && (newData.child('role').val() == 'member' || newData.child('role').val() == root.child('users/' + newData.child('migratedFrom').val() + '/role').val() || (newData.child('migratedFrom').val() == '003645' && newData.child('role').val() == 'president') || (newData.child('migratedFrom').val() == '002531' && newData.child('role').val() == 'developer') || (newData.child('migratedFrom').val() == '003928' && newData.child('role').val() == 'admin')) && !newData.child('isAdmin').exists())`;
// 신규 가입: 메일 인증 후 일반 회원으로 1회 생성
const SIGNUP_CREATE = `(auth != null && auth.uid == $key && !data.exists() && auth.token.email_verified == true && auth.token.email != null && auth.token.email.endsWith('@mmm.com') && newData.child('email').val() == auth.token.email && newData.child('role').val() == 'member' && newData.child('status').val() == 'approved' && !newData.child('isAdmin').exists() && !newData.child('migratedFrom').exists() && !newData.child('legacyVerified').exists())`;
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
    '.read': V,
    // 관리자는 전체 수정 (회원·권한, 정산 구간·비율, 클럽·예산, 감사 로그 정리 등)
    '.write': A,
    users: {
      $key: {
        '.read': `(auth != null && auth.token.firebase.sign_in_provider == 'anonymous' && $key.matches(/^[0-9]{6}$/) && !data.child('migratedTo').exists()) || (auth != null && auth.uid == $key)`,
        '.write': `${MIGRATE_CREATE} || ${SIGNUP_CREATE}`,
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
        // 삭제는 .validate 가 검사하지 않으므로 소유 조건을 .write 에도 둔다 (남의 사번 기록 삭제·덮어쓰기 금지, 관리자는 루트 규칙으로 정리 가능)
        '.write': `${V} && auth.token.email_verified == true && newData.exists() && (!data.exists() || data.child('uid').val() == auth.uid)`,
        '.validate': `newData.hasChildren(['uid', 'name']) && newData.child('uid').val() == auth.uid && (!data.exists() || data.child('uid').val() == auth.uid)`
      }
    },
    clubRegistry: { $clubId: clubNode() },
    yearlyClubRegistry: { $year: { $clubId: clubNode() } },
    globalSettings: { noteOptions: { '.write': M } },
    globalHistory: { $id: { '.write': M } },
    deletedHistoryIds: { $id: { '.write': `${M} && newData.val() == true` } },
    directoryImportedIds: { $id: { '.write': `${M} && newData.exists()` } },
    settlements: {
      $pin: {
        '.write': `(${M} && $pin != '000000' && $pin == ${P}) || (${V} && $pin == auth.uid)`,
        settlementHistory: { '.write': `${M} && $pin != '000000'` },
        directory: {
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
