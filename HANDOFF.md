# 인수인계 문서 (HANDOFF)

> 다른 AI 모델/세션이 이 프로젝트를 이어받을 때 가장 먼저 읽는 문서입니다.
> 작업 규칙의 원본은 [`CLAUDE.md`](CLAUDE.md) 이고, 계산 명세는 [`CALCULATION_SPEC.md`](CALCULATION_SPEC.md) / [`계산식_명세서.md`](계산식_명세서.md), 권한은 [`PERMISSIONS.md`](PERMISSIONS.md) 입니다. 새 작업 전에 `CLAUDE.md`를 먼저 읽으세요.
>
> 이 문서에는 직원 이름·사번·PIN 같은 개인정보를 적지 않습니다. 실제 값은 Firebase 명부(`settlements/000000/directory`)와 사용자 확인으로만 다룹니다.

---

## 1. 프로젝트 개요

- **이름**: 클럽 비용 정산기 (웹앱, GitHub Pages 배포)
- **기술**: 순수 JavaScript(프레임워크 없음), HTML/CSS, Firebase Realtime Database (compat SDK 10.8.0, 익명 인증), Service Worker(PWA)
- **작업 폴더**: `C:\Users\0op64\.gemini\antigravity\scratch\Club expense` (git 저장소, 브랜치 `main`, 원격 `origin/main`)
- **현재 버전**: **v1.7.157** (v1.7.150 이후 작업은 아래 2번 표 참조)
- **주의**: `app\src\main\assets\` 안의 파일은 예전 APK 시절 복사본입니다. **동기화·수정 금지** (CLAUDE.md 3번).

---

## 2. 최근 작업 이력

| 버전 | 커밋 | 내용 |
|---|---|---|
| v1.7.145 | `0b5c549` | 연간결산 PPT에 전체 참석 인원·비회원 수 추가 |
| v1.7.146 | `65c31a0` | 연간결산 미리보기 전체 참석·비회원 표시, 표 열 너비를 데이터 길이에 맞춤 |
| v1.7.147 | `a430dcd` | 연간결산 PPT 클럽별 슬라이드 표에 참석 인원·비회원·전체 참석·실인원 추가 |
| v1.7.148 | `aecbf58` | 클럽별 행사별 행에 실인원 표시 |
| v1.7.149 | `3c2c331` | 클럽별 활동 표의 실인원 열 제거 (실인원은 상단 클럽 비교표에만 표시) — 사용자 요청 |
| v1.7.150 | `e374e38` | 최초 접속 PIN 입력 끊김 수정 + 상단 업데이트 배너 제거 (아래 상세) |
| v1.7.151~153 | `8d0ee12` | 결과 화면·입력 미리보기에 정산 구간 기준 최소 자부담 충족/불충족 줄(배지·애니메이션) 추가 |
| v1.7.154 | `bcb9ec8` | 로그인 PIN 키패드 버튼 간격 확대 |
| v1.7.155 | `2e26317` | 최소 자부담 미달 시 안내 팝업 + [정산 완료]·[정산 확정] 비활성화, 미리보기 "예상 총 자부담 비율" |
| v1.7.156 | `9bd8985` | 승인 건 "이사진 승인 반영" 배지 (v1.7.157에서 대체됨) |
| **v1.7.157** | — | **미달 예외를 관리자 85k 승인 클럽 하나로 한정**(이사진 승인 팝업 답변은 예외 아님), 결과 화면·이메일 "총 자부담 비율"로 통일. 규칙 상세는 [`APP_SPEC.md`](APP_SPEC.md) 7-1 |

### 최소 자부담 판정 규칙 요약 (v1.7.151~157)
- 판정: 1인 행사비(시설비 제외) 구간의 최소 총 자부담(`result.totalSelfPay`) ≤ 실제 자부담(`finalSelfPay`). 표시 전용 — `calc-locked.js`·엑셀 셀 변경 없음.
- 미달이면 팝업 + 버튼 비활성화. 예외는 관리자 85k 승인 클럽뿐. 과거 이력 수정 중에는 안내만.
- 남은 과제: 비용 입력 때의 이사진 승인 팝업(정책값 초과~85,000원)은 그대로라, [네]를 눌러 법인카드를 더 쓰면 미달로 [정산 완료]가 막힌다. 팝업 유지/제거는 사용자 결정 대기.

### v1.7.150 상세

**문제 1 — 최초 접속 시 로그인 PIN 입력이 새로고침에 끊김**
- 원인: `index.html`의 서비스 워커 등록 스크립트에서 `navigator.serviceWorker.addEventListener('controllerchange', …)`가 **무조건** `window.location.reload()`를 호출했습니다. 서비스 워커가 처음 설치되는 방문(컨트롤러 없음 → 새 SW가 `clients.claim()`)에서도 리로드가 일어나, 로그인 화면에서 입력 중이던 PIN이 사라졌습니다.
- 수정: 페이지 로드 시점에 `const hadServiceWorkerController = !!navigator.serviceWorker.controller;`를 저장하고, `controllerchange`에서 `if (!hadServiceWorkerController || refreshing) return;`으로 **이미 SW가 제어하던 페이지에서 새 SW로 교체될 때만** 리로드합니다.
- 검증: 캐시·SW 삭제 후 첫 접속 시 리로드 없음(`hadCtrl=false` 경로 확인), PIN 키패드 클릭·키보드 입력 정상.
- 미재현: 일반 재방문(SW 이미 설치된 상태)에서는 리로드가 재현되지 않았습니다. 재방문에서도 증상이 보이면 추가 조사 필요.

**문제 2 — 상단 업데이트 알림 배너 제거 요청**
- `index.html`에서 `#update-banner` 마크업과 배너 관련 JS(`showUpdateBanner`, `SW_UPDATED` 배너 표시, `#update-reload-btn`/`#update-dismiss-btn` 핸들러, `markUpdateSeen`, `pendingWorker`, `wasCacheJustCleared`)를 삭제했습니다.
- 버전 확인은 로그인 화면의 `#app-version-info`(`v1.7.150 · 2026.12.03 업데이트`)에서 합니다. 클릭하면 업데이트 내역 모달이 열립니다 (`js/init-admin-rest.js`의 `initChangelog`).
- 업데이트 자체는 기존처럼 자동 반영됩니다 (`sw.js`는 install 시 `skipWaiting`, activate 시 `clients.claim`).
- 배너용 CSS(`.update-banner`, `#update-reload-btn`, `#update-dismiss-btn`)는 v1.7.157에서 모두 제거했습니다.

**버전 갱신 위치 (3곳 모두)**: `sw.js`의 `APP_VERSION`, `app.js` 최상단 `APP_VERSION`/`APP_VERSION_DATE`, `js/changelog-data.js`의 `window.APP_CHANGELOG` 맨 위 항목.

---

## 3. 현재 미해결 과제

### 3-1. 전사원 명부 ↔ 로그인 PIN 불일치 점검 (사용자 확인 대기)

규칙: 로그인 PIN은 **사번 뒤 6자리**(앞자리 0 포함). 명부(`settlements/000000/directory`)는 이름 키이며, 각 항목에 `id`(사번 문자열), `ids`(사번 배열), `count`, `counts`가 있습니다. 같은 이름의 동명이인은 한 키를 공유합니다.

읽기 전용 점검 결과 (이전 세션 기준, 사용자 확인 전):
- 회원 계정 12명 중 10명 일치. 불일치 2건, 사번 중복 1건.
- **불일치 1건 (정수연)**: 회원 목록 PIN과 명부 사번이 다름. 사용자에게 실제 사번을 물어본 상태입니다.
  - 실제 사번이 PIN과 같으면 → 명부 사번을 PIN에 맞게 수정.
  - 실제 사번이 명부와 같으면 → 로그인 PIN을 사번 기준 6자리로 변경.
  - 수정 후 읽기 점검을 다시 해서 불일치 0명 확인.
- **불일치 1건 (이원록)**: 사용자는 "다른 것을 확인했다"고 했지만 사번 확정 기록은 없음. 다시 확인 필요.
- **사번 중복 1건**: 서로 다른 두 사람이 같은 사번을 공유. 사용자 확인 후 명부 수정 필요.
- 명부 고유 사번 수는 **1,319명**, 명부 이름 키는 1,276개(동명이인 공유). 사용자가 예상한 인원과의 차이는 사번 중복 확인과 함께 점검할 것.

> 데이터(명부·PIN) 수정은 **사용자 확인 후에만** 진행. 추측으로 바꾸지 말 것.

### 3-2. 로그인 전 `permission_denied` 오류 (미확인)
- 로그인 전 `clubRegistry`, `yearlyClubRegistry`, `clubTotalBudget` 읽기에서 `permission_denied`가 보인 흔적이 있음 → 현재 Firebase 콘솔의 실제 규칙이 저장소 파일과 다를 수 있음.
- 다음 작업자: 사용자에게 Firebase 콘솔의 현재 Realtime Database 규칙을 확인해 달라고 요청.

### 3-3. 보안 재설계 (설계 합의만 됨, 구현 미착수)

**현재 규칙 (`database.rules.json`)**: `{"rules": {".read": "auth != null", ".write": "auth != null"}}` — 익명 인증만 되면 전체 읽기·쓰기 가능. **매우 취약.**

**사용자 요구 구조**: 로그인한 회원은 읽기·쓰기 가능 / 관리자 화면은 사용자가 지정한 사람만 접근.

**합의된 방향 (옵션 1)**: 회원가입은 **이름 + 사번이 전사원 명부와 일치하는 경우에만** 허용. (추가 일회용 코드 방식은 미채택.)

구현 시 고려사항:
1. 가입 핸들러(`js/init-admin-rest.js` 약 132~191행)는 현재 이름·PIN 형식·PIN 중복만 검사합니다. 명부 대조 로직 추가 필요.
2. 기존 계정(`users/{PIN}`)을 명부와 대조하는 **마이그레이션**이 먼저 필요합니다. 불일치 계정을 그대로 두고 규칙을 잠그면 정상 사용자가 막힙니다.
3. 관리자 경로는 `admins/{uid}` 같은 허용 목록으로 제한하는 규칙이 필요합니다. 현재 PIN 기반 로그인과 익명 인증의 관계를 먼저 정리해야 합니다.
4. 규칙을 바꾸기 전 **백업과 롤백 계획**을 세울 것 (CLAUDE.md 5번: 회귀 시 직전 안정 버전으로 롤백 우선).
5. 규칙 변경은 되돌리기 어렵고 실사용자에게 영향이 크므로 **사용자 명시 승인 후** 진행.

---

## 4. 작업 규칙 요약 (CLAUDE.md 기준, 반드시 준수)

1. **모든 설명·커밋 메시지는 한국어** (코드 식별자·주석은 기존 스타일 유지).
2. **계산 로직·엑셀 매핑 임의 변경 금지** — `// ⛔ CALCULATION_LOCKED` ~ `END` 구간은 사용자 서면 요청 없이 수정 불가 (`js/calc-locked.js`, `js/excel-settlement.js` 등).
3. **버그 수정 코드 재수정·롤백 금지 표** (CLAUDE.md 6번) — 해당 함수 수정 전 표를 먼저 확인.
4. **모든 변경의 검증 게이트**:
   - `node --check app.js`, `node --check sw.js` 모두 종료 코드 0
   - 브라우저에서 `pageerror === 0`, `console.error === 0` (단, 기존 아이콘 404는 알려진 사항)
   - 로그인 화면 PIN 키패드 **클릭**과 **키보드 입력**이 모두 동작 (로그인 완료까지 확인하려면 실제 DB에 기록이 남으므로 사용자 확인 후)
5. **버전 bump는 3곳 동시에** (2장의 목록).
6. **커밋·푸시는 사용자가 요청할 때만**.
7. **UI 변경 시 Playwright 검수** — PC 1920×1080, 1440×900, 모바일 뷰포트 확인 권장 (CLAUDE.md 7번).
8. 새 JS/CSS 파일을 추가하면 `index.html`과 `sw.js`의 `ASSETS` 둘 다 등록. CSS는 01→09 순서 고정.
9. 로그인 상태 배지는 `textContent`만 사용 (innerHTML 금지, v1.7.110 규칙).

---

## 5. 개발 환경 / 실행 방법

- **로컬 서버**: `.claude/launch.json`에 `club-expense-static` 설정 (python `-m http.server 8765`). 앱 도구에서 `preview_start`로 실행 (Bash로 서버를 직접 띄우는 것은 권한 거부된 적 있음).
- **접속 주소**: `http://localhost:8765/` (file:// 로 열면 Firebase 로그인이 불안정함).
- **문법 검사**:
  ```powershell
  node --check app.js
  ```
  ```powershell
  node --check sw.js
  ```
- **브라우저 검수**: Playwright MCP(`mcp__plugin_playwright_playwright__*`) 또는 앱 내 브라우저(`mcp__Claude_Browser__*`) 사용 가능. 두 도구 모두 deferred 상태라면 ToolSearch로 스키마를 먼저 로드.
- **서비스 워커 테스트 팁**: 등록과 캐시를 지우면 첫 방문 경로를 재현할 수 있음 (`navigator.serviceWorker.getRegistrations()` → `unregister()`, `caches.keys()` → `delete`).

---

## 6. 주요 파일 지도

| 파일 | 역할 |
|---|---|
| `index.html` | 진입점. 스크립트·CSS 로드 순서 정의. 서비스 워커 등록 스크립트 포함 (v1.7.150 수정 지점) |
| `app.js` | `AppState` 본체, `APP_VERSION` 상수 |
| `sw.js` | 서비스 워커, `APP_VERSION`, 캐시 `ASSETS` 목록, 네트워크 우선 전략 |
| `js/changelog-data.js` | 업데이트 내역 데이터 `window.APP_CHANGELOG` (맨 위가 최신) |
| `js/init-core.js` | 시작 초기화, PIN 키패드 위임 클릭 등록 |
| `js/init-admin-rest.js` | 회원가입 핸들러, 업데이트 내역 모달, 캐시 초기화 버튼 |
| `js/auth-firebase.js` | PIN 로그인, 권한 전환, Firebase 로더 |
| `js/directory.js` | 전사원 명부 (`settlements/000000/directory`) |
| `js/report-yearend-ppt.js` | 연간결산 PPT (v1.7.145~149에서 집중 수정) |
| `js/calc-locked.js` | ⛔ 정산 계산·검증 (수정 금지) |
| `js/excel-settlement.js` | ⛔ 엑셀 셀 매핑 (수정 금지) |
| `database.rules.json` | Firebase 규칙 파일 (현재 `auth != null` 전체 허용 — 보안 재설계 대상) |
| `CLAUDE.md` / `AGENTS.md` | 작업 규칙 원본 (취지 동일) |

---

## 7. 알려진 사항 / 기타 메모

- `icons/icon-192.png`, `favicon.ico` 404: 아이콘 파일이 로컬 저장소에 없음 (기존부터 있던 문제, 기능 영향 없음).
- `app\src\main\assets\` 는 APK 시절 복사본. 건드리지 말 것.
- 서비스 워커 업데이트 흐름: `sw.js` 버전이 바뀌면 설치 → 즉시 활성화 → (이미 제어 중이던 페이지만) 자동 리로드.
- 엑셀 템플릿 수식 캐시 문제로 K4~K30 등은 앱이 직접 값을 계산해 덮어씀 (CLAUDE.md 3장).

---

## 8. 다음 작업자가 가장 먼저 할 일 (체크리스트)

1. `CLAUDE.md` 읽기, `git log --oneline -5`로 현재 상태 확인 (기준 커밋 `e374e38`).
2. 사용자에게 3-1절의 불일치 2건과 사번 중복 1건의 **실제 사번**을 확인 요청 → 확인 후에만 명부·PIN 수정.
3. 사용자에게 **Firebase 콘솔의 현재 Realtime Database 규칙** 확인 요청 (permission_denied 원인 확인).
4. 보안 재설계는 3-3절 합의 내용을 기준으로 설계안을 먼저 제시하고, 사용자 승인 후 구현.
5. 어떤 변경이든 4장의 검증 게이트를 통과한 뒤 버전 bump, 커밋, (요청 시) 푸시.
