# 작업 가이드 (Antigravity 에이전트 필독)

이 문서는 "클럽 비용 정산기" 웹앱 작업 시 **반드시 지켜야 할 규칙**을 정리한 것입니다.
새 작업을 시작하기 전에 이 문서를 먼저 읽으세요.

---

## 0. 데이터 원칙 (최우선 — 어떤 작업에도 예외 없음)

**모든 메인 데이터의 기준은 관리자 권한 보유자가 설정한 공유 데이터다.**
(관리자 전용 PIN `000000` 로그인은 v1.7.1에서 폐지됨 — `settlements/000000/directory` 같은 공유 경로 이름에만 남아 있다.)

- 총 금액, 누적금액, 상품비 금액, 잔여 예산, 정산 구간·비율, 클럽명, 회원 관리, 전사원 명부 —
  이 모든 항목은 관리자가 설정한 Firebase 공유 경로 기준으로 유저 화면에 표시된다.
- 유저 개인 Firebase(`settlements/{PIN}`) 또는 localStorage에 위 항목을 저장하거나 읽는 코드는
  **절대 추가하지 않는다.** 기존에 그런 코드가 있다면 발견 즉시 제거한다.
- 관리자 기준 Firebase 경로: `globalSettings/rules`, `clubRegistry/`, `yearlyClubRegistry/`, `clubTotalBudget`, `globalHistory/`, `deletedHistoryIds/`, `settlements/000000/directory`(공유 전사원 명부), `directoryImportedIds/`(기본 명부 파일 반영 기록)
- 참고 문서: [`APP_SPEC.md`](APP_SPEC.md) — 항목별 계산방법·경우의수·팝업 문구 전체 명세

---

## 1. 절대 규칙 (Hard Constraints)

0. **모든 계산/숫자 표시 관련 버그는 무관용(zero-tolerance) 원칙**
   - 정산 금액은 실제 회사 비용 처리와 직결됨 — "결과값은 맞는데 안내 문구/팝업/표시만 틀린" 경우도
     동일한 심각도로 취급할 것 (예: v1.6.76 자부담 차액 팝업 버그).
   - 계산 관련 코드를 수정하거나 새로 만들 때는 **CALCULATION_SPEC.md / 계산식_명세서.md의 예시값으로
     반드시 직접 대조 검증**.
   - 이벤트 중복 호출, 상태값(`AppState.xxx`) 갱신 순서 등 **부수효과가 있는 로직은 특히 꼼꼼히 점검**
     — "수정 전 값" 같은 기준점은 매번 변하는 상태값이 아니라 고정된 자동계산값을 사용해야 함.
   - 화면에 보이는 모든 금액/비율/카운트(정산 결과, 엑셀, 차트, 명부 카운트, 잔여 예산 등)는
     "어떤 변수에서 왔는지"를 코드로 직접 확인하기 전까지 맞다고 가정하지 말 것.

1. **모든 답변/커밋 메시지 설명은 한국어로 작성** (코드 식별자/주석은 기존 스타일 유지).
2. **계산 로직 & 엑셀 매핑은 절대 임의 변경 금지** ⛔
   - 기준 문서: [`CALCULATION_SPEC.md`](CALCULATION_SPEC.md), [`계산식_명세서.md`](계산식_명세서.md)
   - **코드에서 `// ⛔ CALCULATION_LOCKED` ~ `// ⛔ CALCULATION_LOCKED END` 사이의 모든 코드는**
     **사용자의 명시적 서면 요청 없이는 1행도 수정·삭제·재작성 불가**.
   - 보호 대상 함수 목록:
     - (`js/calc-locked.js`) `SettlementValidator._selfPay` — 4구간 자부담 독립 재계산
     - (`js/calc-locked.js`) `SettlementValidator.validate` — 계산 결과 교차 검증
     - (`js/calc-locked.js`) `SettlementCalculator.calculate` — 핵심 정산 계산
     - (`js/calc-locked.js`) `SettlementCalculator.calculateSelfPayPerPerson` — 인당 자부담 4구간
     - (`js/excel-settlement.js`) `generateExcelFile` 내 `setCellValue` 셀 매핑(K4~K30, L12~L25, 상품비 사용 이력 F29~G35 등) — v1.7.113부터 `CALCULATION_LOCKED` 마커로 보호
   - `SettlementValidator`가 검증 실패(`_validation.valid === false`)를 반환하면
     **커밋 전에 반드시 원인을 찾아 수정**해야 하며, 경고를 무시하고 배포하지 않음.
   - 템플릿 셀 좌표가 바뀌는 경우에도 계산식 자체는 그대로 두고 `setCellValue` 의 ref만 수정.
3. **웹 전용 배포 — APK 자산 동기화 금지**
   - `app/src/main/assets/` 디렉터리에 변경 파일을 복사/동기화하지 않음 (과거에는 했었지만 현재는 웹앱만 운영).
   - **서버: Firebase Hosting `https://3m-club-expense.web.app` (사이트 ID `3m-club-expense`, v1.7.188부터)**. GitHub 저장소는 코드 백업·버전 기록용(비공개 전환 예정)이며 회원 접속과 무관.
     Firebase 프로젝트 ID는 `club-expence`(오타, 변경 불가) — 그 기본 사이트 `club-expence.web.app`은 지울 수 없어 **비활성화**(`firebase hosting:disable`, 404)함 — 이 사이트에 배포하면 다시 켜지므로 `firebase.json`에 넣지 말 것. 임시로 만든 `club-expense` 사이트는 삭제함.
     옛 GitHub Pages 주소(`*.github.io`)로 들어오면 `index.html` 맨 위 스크립트도 정식 주소로 이동시킴.
     비밀번호 재설정 메일 링크가 현재 주소를 쓰므로 정식 주소는 Firebase Authentication → 승인된 도메인에 등록되어 있어야 함.
   - 배포 폴더는 `tools/build-hosting.js`가 **허용 목록**으로 만든 `hosting-public/`만 올라감 (문서·스크린샷·서명키·명부 파일 업로드 금지).
     앱에 새 파일(JS/CSS/이미지 등)을 추가하면 `index.html`·`sw.js` ASSETS와 함께 이 허용 목록도 확인할 것 (sw.js ASSETS 누락은 빌드가 오류로 막음).
4. **권한 모델 변경 시 [`PERMISSIONS.md`](PERMISSIONS.md) 갱신**
   - 관리자 전용 비밀번호(`000000`) 로그인은 폐지됨(v1.7.1). 모든 회원은 본인 PIN으로 로그인 시 사용자 페이지로 먼저 진입하며, 관리자 권한 보유자(`role: 'president'` 회장 이현준 `003645`, `role: 'developer'` 개발자 김종필 `002531`, `role: 'admin'` 추가 관리자)에게만 상단 `[👑 관리자 페이지]` 전환 버튼이 노출됨. (단, 전사원 명부 공유 경로 `settlements/000000/directory`는 유지)
5. **데이터 동기화 기능은 신중하게**
   - 계정(PIN)별 `directory`(전사원 명부 누적 카운트)는 **계정 독립 저장**이며, 계정 간 공유/병합 시도(v1.6.69~73)는
     카운트 초기화 사고를 일으켜 **전면 롤백(v1.6.74)** 됨. 유사한 "공유/병합" 기능은 다시 시도하기 전
     반드시 사용자와 설계를 재확인할 것.
   - 사용자가 회귀(데이터 초기화 등)를 보고하면 **추가 패치보다 즉시 직전 안정 버전으로 롤백**을 우선.
6. **버그 수정 코드 — 재수정·롤백 금지** ⛔ (아래 표의 각 항목은 재발 버그를 잡은 fix임)

   | 함수 / 위치 | 핵심 불변량 | 수정 버전 | 재수정 시 재발하는 버그 |
   |---|---|---|---|
   | `_countAttendeesByEmpId` | 사번(`employeeId`) 없는 참석자는 **무조건 스킵** — 이름 기반 폴백 코드 없음 | v1.6.198 | 동명이인 카운트 오귀속 (이진호 4277↔4035 혼용) |
   | `recalculateDirectoryCountsFromGlobal` | 비동기 처리 완료 후 `if (this.isLoggedIn) this.render()` 호출 필수 + `cur.count` 집계합 동기화 | v1.6.197 | 전사원 명부 카운트 0회 표시 |
   | `loadClubRegistry` | `.on('value', ...)` 등록 **직전** 반드시 `.off('value')` 호출 | v1.6.200 | 탭 전환마다 리스너 누적 → 클럽 중복 생성 |
   | `renderAdminDashboard` step 3 | `AppState.loadClubRegistry().then(...)` **재호출 금지** — UI 함수 직접 호출, `renderAllCharts`는 호출하지 않음(rAF+`.then()` 담당) | v1.6.200~201 | 리스너 누적 / 차트 3중 렌더 깜빡임 |
   | `renderClubManagement` | Firebase 동기화 쓰기는 `historyLoaded === true`일 때만 (`needsUpdate && firebaseDb && historyLoaded`) + **DOM `forEach` 루프 안에서 `firebaseDb.ref().update()` 직접 호출 절대 금지** (반드시 `DocumentFragment` 조립 및 `listContainer.replaceChildren()` 완료 후에 일괄 `update()` 호출 + `_isRenderingClubManagement` 재진입 가드 유지 + `yearlyClubRegistry` 동시 동기화) | v1.6.201, v1.7.39 | 이력 로드 전 0원이 공유 clubRegistry를 덮어씀 / 루프 도중 동기적 Firebase `.on('value')` 리스너가 `renderClubManagement()`를 재진입 호출해 `11. Next mile` 아래에 바깥 루프의 나머지 행(`2. 넷짱`~`11. Next mile`)이 중복으로 이어 붙음 |
   | `renderAdminDashboard` globalHistory `.then()` | `historyLoaded = true` 세팅 + `renderClubManagement()`·`updateChartsBudgetStats()` 호출 유지 | v1.6.199~201 | 잔여예산·차트 통계 타일 0원 표시 |
   | `updateHistoryEntry` | 이력 금액 수정 시 `clubRegistry.usedBudget`/`.prizeUsed`를 **차액(delta)만큼만** 보정 (전체 재계산 아님, 새 값 통째로 더하기 아님) | v1.6.213 | 이력 수정 시 예산이 새 금액만큼 추가된 것처럼 잘못 반영 |
   | `getClubUsedBudget` | `editingHistoryId`가 설정된 동안 이 이력 자신의 기존 지원금(`_editingOriginalSupport`)을 "이미 사용한 금액"에서 반드시 제외 | v1.6.214 | 이력 수정 화면에서 자기 자신과 비교돼 잔여 예산 초과 오탐 |
   | 자부담 최종값 산출 전체 (`render`/`finalizeSettlement`/`downloadExcelOnly`/`edit-mode-done-btn`/`generateExcelFile`) | `AppState.selfPayManuallyOverridden` **플래그로만** "수동 수정 여부" 판단 — `lastCalculatedSelfPay > 0` truthy 체크 금지 | v1.6.215 | 전액 법인카드(itemSelfPay=0원) 항목이 구간표 참고값으로 잘못 새는 회귀 |
   | `_calcCorpForItem` | 법인카드 제안액 = `min(정책상 한계기여분, 클럽잔여예산 - 이번 세션 기배정 corporateAmount 실제합)` — 두 캡을 하나로 합쳐서 계산 금지 | v1.6.216 | 앞 항목 법인카드를 수동으로 예산 전액까지 올려도 뒤 항목에 계속 법인카드 제안됨 |
   | 비용 항목 추가 폼의 예산 초과 검증(① 클럽별, ② 전체 총 예산) | 검증 기준은 **"이 항목에 실제로 배정하려는 법인카드 금액"(`_requestedCorp`)** — 항목 전체 금액의 구간표 추정치(`_newSupport`)로 비교 금지 | v1.6.217, v1.7.161 | 법인카드 0원(전액 자부담)으로 두어도 예산 소진 시 항목 추가 자체가 차단됨 / ② 전체 총 예산에서 이번 정산 다른 항목의 법인카드(`_existItems` corporateAmount 합)를 빼지 않아 항목을 나눠 넣으면 총 예산 초과 (v1.7.161부터 ①·② 모두 차감, 기준 연도 = 정산 날짜 연도) |
   | `finalizeSettlement` | `clubRegistry.{id}.allowOverLimitSupport`(85,000원 초과 승인)는 **정산 확정 시 무조건 `false`로 리셋** — "사용했을 때만" 조건부 리셋 금지 | v1.6.221 | 1회성 승인이 영구 설정처럼 계속 켜진 채로 남음 |
   | 버전 bump 워크플로 | `sw.js`의 `APP_VERSION`과 `app.js` 최상단의 `APP_VERSION`/`APP_VERSION_DATE`를 **항상 함께** 올릴 것 — 하나만 올리고 끝내지 말 것 | v1.6.224 | "업데이트 내역" 모달(`CHANGELOG` 데이터는 v1.7.112부터 `js/changelog-data.js`)에서 신규 버전이 통째로 누락(v1.6.187~223, 37개 버전 사고) |
   | 대시보드 차트 클럽 색상 | 클럽 막대/라벨 색은 반드시 `getClubColorMap()`/`clubColorFor()`를 거쳐서 배정 — 차트 자체의 로컬 `palette[idx % ...]` (그 차트만의 정렬/필터 순서 기준 인덱스) 되돌리기 금지 | v1.6.226 | 같은 클럽인데 차트마다 색이 달라져 한눈에 매칭 안 되는 문제 재발 |
   | `_calcCorpForItem` 시설비 계산 | 시설·장비는 **항상 인당 `rules.facilityLimit`(기본 85,000원) × 참석 인원수** flat 한도만 적용 — 행사비 4구간 공식과 절대 풀링/합산하지 말 것(v1.6.228~229에 풀링 시도했다가 v1.6.232에서 "시설비는 인원수와 무관한 정액 비용"이라는 결론으로 최종 롤백됨). 한도는 정산 1건 전체 기준 — 같은 세션의 다른 시설비 항목 법인카드와 **합산**해 잔여분만 제안/허용하고, 수동 입력 초과는 제출 시 차단(⓪-2 검증) | v1.6.232~233 | 시설비가 인당 구간표에 잘못 얽히거나, 항목을 쪼개면 한도를 우회할 수 있게 됨 |
   | `clearClubData` / `resetSettlementSession` | `previousPrizeTotal`은 **0으로 하드리셋 금지** — 반드시 `clubRegistry[clubId].prizeUsed`로 복원 (`finalizeSettlement`와 동일 방식) | v1.6.233 | 클럽 전환/정산 초기화 직후 상품비 연 50만원 한도 검증이 "누적 0원" 기준으로 계산돼 한도 초과 등록이 통과됨 |
   | `finalizeSettlement` / `updateHistoryEntry` Firebase 쓰기 | 공유 이력·개인 이력·누적액은 **루트 다중 경로 update + 서버 증분**으로 원자 저장하고, 성공 전 세션 초기화 금지. 오류는 호출부까지 다시 throw | v1.6.239 | 저장 실패인데 성공 표시·입력 초기화 / 동시 정산 누적액 덮어쓰기 |
   | 이력 참석자 수정·삭제 / `buildDirectoryCountsForHistory` | 누적 횟수는 남은 현재 연도 이력 전체를 **사번 기준으로 재집계**하고 관리자·작성자 `directory`를 이력과 함께 원자 저장. 단순 `count - 1` 금지 | v1.6.240 | `counts[사번]`은 그대로라 화면 누적 횟수가 수정·삭제 전 값으로 남는 문제 |
   | 정산 이력 행사 사진 | 신규·수정 이력에 `eventPhotos`를 저장하고 `downloadHistoryExcel`에서 이력 사진으로 교체 후 기존 세션 사진을 `finally`에서 복원 | v1.6.240 | 과거 엑셀에 사진 누락 또는 현재 작성 중인 다른 정산 사진 혼입 |
   | 정산 이력 첨부 보관 | v1.6.242 이후 확정 이력의 사진·영수증 원본은 `globalHistory`에만 보관하고 개인 이력에는 `mediaStoredInGlobal` 표식과 메타데이터만 저장. 과거 이력은 보존 기한 전까지 원본 제거 금지 | v1.6.242 | 개인 이력 중복으로 Firebase 용량 급증 또는 과거 첨부 조기 유실 |
   | 현재 참석자 중복 차단 | `addAttendee`에서 이름과 무관하게 사번(`employeeId`) 중복을 검사하고, 수정 중인 본인만 예외로 둔다. 화면 입력 검사만으로 대체 금지 | v1.6.243 | 다른 호출 경로 또는 이름 오타로 동일 사번이 여러 명 등록되어 참석자 수·누적 횟수 왜곡 |
   | 참석자 중복 안내 UI | 동일 사번 차단 시 브라우저 `alert()`를 사용하지 말고 `#attendee-duplicate-hint`와 두 입력칸의 `aria-invalid`로 안내. 이름·사번 입력 또는 수정 취소 시 반드시 초기화 | v1.6.244 | 기본 브라우저 알림이 화면을 가리고 사용자 경험 저하 또는 이전 경고가 계속 남음 |
   | 관리자 이력 정렬 / 연간 예산 차트 | 이력은 `settlementDate` 최신순(`id`는 동률 보조), 연간 예산 사용액은 `priorUsed + 올해 finalSupportAmount`만 사용 | v1.6.241 | 늦게 등록한 과거 정산이 위로 노출 / 전년도 지출이 현재 연간 예산에 중복 합산 |
   | 개인 이력 동기화 (`_bindPersonalHistoryListener` / `save`) | `settlements/{PIN}/settlementHistory`는 로그인 중 실시간 리스너로 갱신하고, `save()`는 `.update()`로 세션 필드만 쓰며 `settlementHistory`를 포함하지 않는다. `.set()` 복귀·이력 포함 금지 | v1.7.108 | 다른 회원·관리자가 수정·삭제한 이력이 작성자의 다음 저장/정산 확정 때 되살아남 |
   | 공유 명부 저장 (`settlements/000000/directory`) | 정산 확정·이력 수정·삭제 시 사원별 `count`/`counts` 패치로만 저장. 패치가 비었을 때 명부 전체를 계산 결과로 덮어쓰는 폴백 금지 | v1.7.109 | 명부를 못 읽은 순간 빈 명부로 덮어써 전 직원이 사라짐 |
   | `bulkImportDirectory` (js/directory.js) | (v1.7.186부터 호출 없음 — 공개 명부 파일 `lib/employee_directory.json` 삭제, 명부는 DB만 사용. **v1.7.189 함수 자체도 삭제.** 개인정보 보호를 위해 파일·일괄 반영 기능 재추가 금지. 아래는 예전 불변량 기록) 기본 명부 파일 → 공유 명부는 **추가 전용**. 공유 명부 수신(`_directorySharedLoaded`) 후에만 쓰고, `directoryImportedIds`에 기록된 사번은 다시 추가하지 않으며, 삭제·이름 변경은 하지 않음 | v1.7.109 | 관리자가 삭제한 퇴사자가 매 로그인마다 되살아나거나 직접 등록한 직원이 지워짐 |
   | 회원 입력값 화면 출력 (innerHTML 템플릿 전체) | 회원이 저장한 문자열(이름·사번·항목명·날짜·id·비고·요청사항 등)은 `escapeHtml`(또는 전역 `escapeHtmlText`)로, 사진·영수증 `<img src>`는 `safeImageSrc()`(data:image base64·https만 허용, js/ui-modals.js)로 넣는다. 숫자 칸은 `Number()`로 변환. `textContent`로 넣을 수 있으면 그쪽 우선 | v1.7.194 | 다른 회원이 저장한 값에 넣은 스크립트가 관리자·회원 화면에서 실행됨 |
   | 로그인 상태 배지 (`statusBadge`) | 사용자 이름이 들어가는 배지는 `textContent`로만 쓰고 PIN은 가린 끝자리(`••••12`)도 포함해 표시하지 않음 (v1.7.178 로그인 직후 배지, v1.7.189 `syncHeaderAdminButton` 배지까지 제거 — 역할 문구는 `getRoleBadgeText()` 하나로). `innerHTML` 복귀 금지 | v1.7.110, v1.7.178, v1.7.189 | 이름에 넣은 스크립트가 실행됨 / PIN 화면 노출 |
   | 명부 사본 미저장 (`save`, js/directory.js) | 전사원 명부는 `settlements/000000/directory`만 기준 — `localStorage club_expense_directory`·`save()`의 `directory` 필드·개인 경로 미러 쓰기 재추가 금지 (작성자 `directory` 원자 저장 행은 별도 유지) | v1.7.110 | 공용 PC에 직원 명단 잔류, 저장마다 명부 전체 업로드 |
   | 저장 실패 처리 (`reportSaveFailure`, js/ui-modals.js) | Firebase·localStorage 쓰기 실패를 `.catch(() => {})`로 버리지 말고 `window.reportSaveFailure?.(...)`로 기록 (사용자 데이터는 안내, 내부 정리는 `notify:false`) | v1.7.110 | 저장 실패를 사용자가 모름 |
   | 관리자 이력 실시간 동기화 (`ensureGlobalHistorySync`) | `renderAdminDashboard` 2단계 직전 `globalHistory`·`deletedHistoryIds` 실시간 연결 유지(특정 콜백만 `off`), 로그아웃 시 `__releaseGlobalHistorySync`. 기존 `.once().then()` 처리 흐름은 그대로. 차트 탭이 열려 있을 때 `.then()`의 최종 `renderAllCharts`(진입 애니메이션)는 `requestAnimationFrame`으로 미뤄 탭 진입 rAF 렌더 **뒤에** 실행 | v1.7.110~111 | 탭 전환마다 전체 이력 재다운로드 / 캐시 즉시 응답으로 진입 애니메이션이 덮어써져 사라짐 |
   | 정산 결과 "인당 자부담 비용" 표시 (`updatePerPersonSelfPayDisplay`) | 큰 숫자는 **항상 구간표 값**(`perPersonSelfPay`), 실제 1인 부담(`finalSelfPay ÷ 인원`)은 기준과 다를 때만 아래 작은 줄에 표시. 정산 화면 렌더와 총 자부담 직접 수정 두 경로 모두 이 함수만 사용 | v1.7.117 | 한 칸에 실제 값·기준 값이 섞여 표시 (실제 0원인데 기준 값 표시 등) |
   | 연도별 누적 저장 (`ClubYearLedger`, js/club-year-ledger.js) | 정산 확정·이력 수정·삭제의 `usedBudget`/`prizeUsed` 증분은 **반드시 `ClubYearLedger.addUsageUpdates`로** — 정산일 연도 스냅샷(`yearlyClubRegistry/{연도}/{clubId}`)과, 올해 이력일 때만 공용 `clubRegistry`. 같은 경로는 합산한 순수 차액만 서버 증분(연도 바뀐 수정 = 옛 연도 -원래, 새 연도 +새 금액). 스냅샷 없는 과거 연도에 부분 필드 쓰기 금지. 1회성 승인 해제는 `addApprovalResetUpdates`(공용+올해+정산 연도) | v1.7.159 | 작년 날짜 정산·수정이 올해 누적에 더해지고 삭제해도 안 빠짐 / 올해 스냅샷 승인이 안 꺼짐 |
   | 정산 화면 예산 기준 연도 (`getClubBudget`/`getClubUsedBudget`) | 기준 연도는 **정산 날짜 입력값의 연도**(`ClubYearLedger.settlementYear()`), 연도 판정은 `getHistoryEntryYear`. 수정 중 원본 지원금 제외는 원본이 그 연도일 때만. 사용자 사용 요약(`getClubUsageSummaryData`) 사용액은 이력 합계만(누적 캐시와 max 금지) | v1.7.159 | 조회 연도·정산 연도가 섞여 다른 해 예산과 비교 / 사용자·관리자 잔여 예산 불일치 |
   | 지난 연도 조회 전용 (`ClubYearLedger.isPastYear`/`isPastYearEntry`, `window.__blockIfPastYearSettlement`) | 올해보다 이전 연도 이력은 **수정·삭제 불가**(버튼 숨김 + `loadHistoryEntryForEdit`·`updateHistoryEntry`·`deleteAdminHistoryEntry` 함수 내부 차단). 조회 연도가 지난 연도면 비용 항목 추가·정산 완료·정산 확정 차단, 달력에서 지난 연도 날짜 선택 불가, `finalizeSettlement`도 지난 연도 날짜 거부. 상품비 한도 표시는 조회 연도 규칙(`getRulesForYear(연도, clubHistory)`)과 그 해 이력 합계 | v1.7.160 | 지난 연도 결산 자료가 사후에 바뀜 / 작년 조회 중 올해 한도·누적이 표시됨 |
   | 총 자부담 직접 수정 (`applySelfPayChange`, js/init-photo-feedback.js) | 허용 범위 = max(구간 최소 자부담, 총비용 − 클럽 잔여 예산) ~ 총비용. 벗어나면 조정 후 **실제 적용 금액**으로 팝업 안내. 화면 갱신은 `render()` 한 경로 | v1.7.159 | 자부담을 낮춰 잔여 예산을 넘는 지원금 확정 / 팝업 문구와 실제 적용값 불일치 |
   | 정산 완료 순서 (`send-email-btn`, js/init-settlement-actions.js) | **엑셀 저장 → 이력 저장 → 이메일 발송**. 메일 본문·첨부는 저장 전에 `generateEmailReport`/`prepareReportAttachments`로 미리 생성. 저장 실패 시 메일 발송 금지 | v1.7.159 | 회사에 보고 메일은 갔는데 이력·예산엔 기록이 없음 |
   | 구간 기준 최소 자부담 판정 (`getSelfPayStandard` / `AppState.applySelfPayStandard` / `syncSettlementActionButtons`, js/state-render.js) | 판정은 **1인 행사비(시설비 제외) 구간의 최소 총 자부담(`result.totalSelfPay`) ≤ 실제 자부담(`finalSelfPay`)**. 미달이면 판정이 바뀐 순간 안내 팝업 + [정산 완료]·[정산 확정] 비활성화(클릭 핸들러 이중 차단). **유일한 예외는 관리자 85k 승인 클럽(`allowOverLimitSupport`)** — 이사진 승인 팝업 답변은 예외 아님. 과거 이력 수정 중에는 안내만. 총 자부담 직접 수정 경로도 `applySelfPayStandard` 호출 필수. 표시 전용 — 계산 로직·엑셀 셀 불변 | v1.7.151~157 | 최소 자부담 미달 정산이 그대로 확정됨 / 총 자부담 수정 후 버튼 상태가 갱신 안 됨 |

   - 위 항목 중 하나라도 되돌리거나 "리팩토링"하면 대응하는 버그가 즉시 재발함.
   - 구조 변경이 꼭 필요한 경우 먼저 사용자에게 위 표를 보여주고 명시적 승인을 받아야 함.

7. **로그인/런타임 구문 오류(`SyntaxError`) 원천 차단 — 파일 편집 및 배포 게이트** ⛔
   - **동일 파일(`app.js` 등)에 대해 한 턴에 여러 개의 `edit_file`을 병렬로 동시 호출 절대 금지**: 파일 동시 쓰기 경합으로 중간 블록(예: `9287`줄 요청사항 모달 영역)이 잘려 나가면 전체 스크립트 파싱이 중단되어 로그인 화면 PIN 버튼·키보드 입력이 먹통이 되는 치명적 장애(v1.7.35, v1.7.44)가 발생함. 동일 파일 내 여러 수정은 반드시 1회씩 순차 실행할 것.
   - **커밋·푸시 전 필수 검증 게이트 (예외 없음)**:
     1. `node --check app.js` 및 `node --check sw.js` 단독 실행 시 종료 코드 `0` 확인.
     2. Playwright 실제 브라우저 검수에서 **`pageerror === 0`**, **`console.error === 0`** 확인.
     3. 로그인 화면(v1.7.178부터 이메일·비밀번호 로그인 `#new-auth-modal`만 존재, PIN 로그인 화면 삭제)이 표시되고, 이메일·비밀번호 입력칸·[로그인]·[기존 PIN으로 계정 전환]·[신규 가입] 버튼이 정상 작동하는지 매 배포 전 반드시 직접 확인. 하나라도 실패하면 절대 커밋·푸시 금지.

---

## 2. 작업 워크플로 (매 변경 시 필수)

```
1. 파일 수정 (app.js / js/*.js / index.html / css/*.css 등)
2. node --check app.js   ← 문법 오류 확인
3. 버전 상수 2곳을 함께 1 증가 (현재 값은 `sw.js`의 `APP_VERSION` 참조) — **아래 두 곳 모두 빠짐없이 bump**:
   - `sw.js` 의 `APP_VERSION`
   - `app.js` 최상단의 `APP_VERSION`/`APP_VERSION_DATE` (로그인 화면 버전 라벨의 즉시 표시값 +
     "업데이트 내역" 모달이 이 값을 기준으로 그룹핑함 — v1.6.187~223 구간에서 이 상수만 37개
     버전 동안 안 올라간 사고가 있었음, v1.6.224에서 재동기화)
4. `js/changelog-data.js`의 `window.APP_CHANGELOG` 배열 맨 위에 새 버전 항목 1줄 추가 (v1.7.112부터 app.js에서 분리 — 업데이트 내역 모달 데이터)
5. git add -A && git commit -q -m "..." && git push -q   ← 코드 백업 (회원 화면에는 반영 안 됨)
6. firebase deploy --only hosting   ← 이걸 해야 회원 화면(3m-club-expense.web.app)에 반영됨
   (계정 gochujangs33 으로 이 폴더에 지정됨)
7. DB 규칙을 바꿨으면: node tools/build-database-rules.js database.rules.json → 에뮬레이터 권한 테스트 → 앱 배포(6) 뒤에
   firebase deploy --only database   ← 규칙 게시 (사용자 요청으로 v1.7.193부터 콘솔 대신 CLI로 직접 게시, 순서: 앱 먼저 → 규칙)
```

- `sw.js`는 네트워크 우선 캐시 전략 + 업데이트 배너 트리거용 — 변경 시 버전 bump 누락하면 사용자에게 변경사항이 반영 안 됨.
- `app.js`의 `APP_VERSION`/`APP_VERSION_DATE`는 로그인 화면 버전 라벨이 서버 재확인 전 "즉시" 표시하는
  값이고, 업데이트 내역 모달 데이터는 `js/changelog-data.js` — `sw.js`만 올리고 이걸 빠뜨리면 인앱 "업데이트 내역"에
  새 버전이 누락된다.

---

## 3. 정산 계산 핵심 요약 (자세한 내용은 CALCULATION_SPEC.md 참조)

- 비용 카테고리: 행사비(EVENT) / 시설·장비(FACILITY) / 상품(PRIZE)
- 인당 행사비 = 행사비 합계 ÷ 참석자 수
- 인당 자부담 4단계 구간 (가/나/다/라, `AppState.rules`로 관리자가 한도·비율 조정 가능) — **정책상 최소
  참고값**으로만 쓰임 (인당 자부담 비용 표시, 엑셀 K20/K21/K22):
  - 가: ≤30,000원 → 0%
  - 나: ≤60,000원 → 20%
  - 다: ≤120,000원 → 60,000×20% + (초과분)×40%
  - 라: >120,000원 → 비용 - 85,000원
- **실제 자부담/지원금(v1.6.215+)** = 항목별 개인카드/법인카드 금액 합계(`itemSelfPay`/`itemSupportAmount`,
  카테고리 무관) — 최종 지원금·클럽 예산 차감·엑셀 K24/K25/L25/K30·이메일 보고서가 이 값을 기준으로 함.
  사용자가 "총 자부담 금액" 직접 수정 가능 (`lastCalculatedSelfPay` + `selfPayManuallyOverridden` 플래그),
  수정 시 그 값이 `finalSelfPay`로 우선 적용됨.
- **구간 기준 충족/불충족 표시(v1.7.151~157)**: 결과 화면 "총 자부담 비율" 아래와 입력 미리보기에
  "나구간 · 행사비 기준 자부담 20.2% [✔ 충족]" 형태로 표시. 비율 분모는 **행사비**(시설비 제외) — "총 자부담 비율"
  (분모 총비용, 엑셀 K25와 동일)과 별개. 미달이면 빨간 "✖ 불충족 (N원 부족)" + 안내 팝업 + [정산 완료] 비활성화.
  관리자 85k 승인 클럽만 파란 "관리자 85k 승인"으로 예외 허용.
- 엑셀(`lib/template.xlsx`) 수식 캐시 문제로 K4~K30 등 핵심 셀은 앱이 직접 값 계산해 덮어씀.
- **행사비 인당 지원 한도 초과 확인(v1.6.221)**: (기존 법인카드 합계 + 이번 항목 법인카드) ÷ 인원이
  **정책 계산값**(구간표로 실제 행사비 계산한 인당 지원액)을 초과~85,000원 이내면 그 자리에서 이사진
  승인 팝업(`showCorpOverLimitModal`, 네=진행·아니요=정책값 원복). **85,000원 자체를 초과**하면 팝업 없이
  클럽별 사전승인 설정(`clubRegistry.{id}.allowOverLimitSupport`, 관리자가 "클럽 관리"에서 토글)만 확인 —
  승인된 클럽은 잔여예산 내 최대치로 자동 진행, 미승인이면 정책값으로 자동 원복. 두 경우 모두 클럽 잔여
  예산 자체는 초과 불가(하드캡). **이 승인은 1회성** — `finalizeSettlement()`에서 정산이 확정되면 실제
  사용 여부와 무관하게 자동으로 미승인 상태로 되돌아감(재사용 시 매번 재승인 필요). 시설·장비의 자체
  사전승인 흐름(`showFacilityApprovalModal`, v1.6.142)과는 별개.
- **시설·장비(FACILITY) 법인카드 제안 — 인당 flat 한도(v1.6.232, 최종)**: 시설비는 인원수에 비례하는
  "정액성 비용"이라 행사비 4구간 공식을 적용하지 않는다 — 대신 항상 인당 `rules.facilityLimit`(기본
  85,000원) × 참석 인원수까지만 법인카드로 제안하고, 초과분은 자동으로 자부담(개인카드)이 된다. 이
  계산은 세션의 다른 행사비/시설비 항목과 전혀 풀링·합산되지 않는다(v1.6.228~229에서 "행사비와 인당
  지원 한도 풀에 합산" 방식을 시도했었으나, "시설비는 인원수 무관 정액 비용"이라는 결론으로 v1.6.232에서
  최종 롤백됨). 카테고리 선택 시 "시설 및 장비 이용에 대해 임원진의 승인을 받으셨나요?" 안내 팝업
  (`showFacilityApprovalModal`)이 뜨지만 **확인 버튼 하나뿐이고 계산 분기가 없다** — 단순 알림일 뿐,
  위 공식은 팝업 응답과 무관하게 항상 동일하게 적용된다.

---

## 4. 권한 모델 요약 (자세한 내용은 PERMISSIONS.md 참조)

| 구분 | 비용 항목 CRUD | 정산 확정/이력 조회 | 이력 삭제 | 전사원 명부 등록 | 명부 삭제 | 명부 카운트 수정 | 정산 구간/비율 설정 | 클럽/회원 권한 관리 |
|---|---|---|---|---|---|---|---|---|
| 일반 회원 (`member`) | O | O (선택 클럽 공유) | O (로그 자동 기록) | O (등록·이름 수정, v1.7.184) | O (로그 자동 기록, v1.7.184) | X | X | X |
| 회장(`president`, 003645) / 개발자(`developer`, 002531) / 추가 관리자(`admin`) | O | O (전체) | O | O | O | **O (전용)** | O | O (상단 `👑 관리자 페이지` 버튼 전환) |

- 모든 사용자는 로그인 시 **사용자 페이지**로 먼저 접속되며, 관리자 권한 보유자에게만 상단 **`[👑 관리자 페이지]`** ↔ **`[👤 사용자 페이지]`** 전환 버튼이 표시됨 (v1.7.1).
- 전사원 명부 "올해 누적 N회" 카운트: **관리자 권한 보유자만 직접 수정 가능**, 정산 확정 시 자동 +1.
- 매년 1월 첫 로그인 시 직전 연도 카운트를 `directory[이름].history[연도]`에 보관 후 0으로 리셋 (삭제 아님).

---

## 5. 주요 UI/기능 구조 (최근 추가/변경된 핵심 영역)

- **차트 탭**: 월별 추이(v1.6.254 세로축·합계 한국 원화 단위 표기) / 클럽별 예산 소진율 / 카테고리 비중 / 클럽별 정산 횟수(v1.6.252 클릭 시 올해 클럽 사용 내역) /
  클럽별 참석 인원 중복 제외(v1.6.234, v1.6.251 호버 명단·클릭 명단복사) / 최근 정산 알림(v1.6.275 참석 인원·명단 통합) / 자부담 추이 — 전부 `maintainAspectRatio:false` +
  `.chart-canvas-wrap` (320px / 모바일 260px). 클럽 필터(`selectedOverallClubs`) 공통 적용.
- **차트 클럽 색상 통일(v1.6.226)**: 클럽 단위 막대를 그리는 모든 차트는 전부
  `getClubColorMap()`(전체 클럽 레지스트리를 이름순 고정 정렬해 만든 클럽명→색 매핑)을 통해 막대색을
  정함 — 같은 클럽은 항상 같은 색. 예산 소진율 차트는 막대색 대신 소진율 % 숫자 글씨색을
  `getUsageRiskColor()`(안전 초록/주의 노랑 80%↑/초과 빨강 100%↑)로 표시.
- **클럽별 참석 인원(중복 제외) 차트(v1.6.234, v1.6.251)**: 고유 인원 판정은 사번(`employeeId`) 우선 — 동명이인은
  사번이 다르면 서로 다른 사람. 사번 없는 참석자만 이름 폴백. 올해(현재 연도) 이력만 집계, 많은 순 정렬. 호버로 이름·사번을 보고, 막대 클릭 시 고유 참석자 명단을 확인·복사.
- **자부담 / 회사지원금 추이(v1.6.252)**: 선택된 차트 필터 범위의 총 회사 지원금·총 자부담 비용을 카드 상단에 표시.
- **전체 작업 로그(v1.6.276)**: 로그인·접속 자체는 저장·표시하지 않고 실제 자료 입력·추가·수정·업데이트·삭제만 기록한다. PC는 전체 화면, 모바일은 간략 목록이며 항목 클릭 시 작업자·연월일 시분초·대상·변경값 상세를 펼친다.
- **클럽별 정산 횟수(v1.6.253)**: 막대 클릭 시 해당 클럽의 올해 행사별 비용·지원금·자부담·총 비용과 관리자 기준 클럽 총 예산·현재 잔여 예산 요약 팝업을 표시.
- **클럽별 정산이력 탭** (관리자):
  - 클럽 선택 드롭다운 없이, 등록된 모든 클럽의 예산·잔여 예산·행사별 비용 표를 즉시 표시 (v1.6.260)
  - "정산인 선택" 드롭다운: 전체 이력 기준 정산인이 **2명 이상일 때만 표시**, 1명이면 자동 숨김
  - 마지막 확인 이후 새 정산은 해당 클럽에 `신규 등록 N건`으로 표시
  - 행사별 참석 인원 숫자를 누르면 이름·사번 명단을 확인·복사 가능
  - 행사 날짜를 누르면 해당 정산 이력 수정 화면으로 바로 이동하며, 총 상품비 사용액도 함께 표시 (v1.6.261)
  - 관리자 페이지의 각 행사 행에 삭제 버튼을 표시하며, 정산 날짜 선택 시 동일 클럽의 같은 날짜 이력이 있으면 안내한다. (v1.6.266)
  - 관리자 전체 사용 요약에서 수정한 이력은 수정 모드 진입 시 원본을 보관해 현재 클럽 목록과 무관하게 날짜·금액을 저장한다. (v1.6.267)
  - 각 항목에 "정산인: OOO" 표시 (`entry.creatorName`)
  - 삭제 시 globalHistory + 작성자 개인 이력 + 참석자 누적 카운트 + 클럽 사용 예산을 동시 처리 (사용자 페이지에서도 로그인 회원이 삭제 가능, 감사 로그 자동 기록)
  - 각 클럽 카드에서 연간 행사별 비용 표를 즉시 확인 가능 (v1.6.260)
- **일반 사용자 정산 이력(v1.6.265)**: 클럽별 사용 요약·총 상품비·행사별 비용 표를 바로 표시한다. 로그인한 회원은 선택한 클럽의 행사 날짜를 눌러 작성자와 관계없이 수정할 수 있으며, 원 작성자의 개인 이력·참석 누적도 함께 동기화한다. 참석 인원은 이름·사번 명단 확인·복사, `엑셀` 버튼은 본인 이력 재다운로드를 제공한다.
- **정산 결과 화면**: "클럽 잔여 예산" 표시 (연간 예산 - 사용액, 음수면 경고색)
- **정산 이력** (일반 회원): 선택한 클럽의 공유 이력을 조회·수정·삭제 가능 (삭제 시 감사 로그 자동 기록)
- **관리자 시작 안내(v1.6.247)**: 대시보드 상단의 3개 바로가기(클럽·예산 / 정산 기준 / 현황)를 유지. 클럽·예산과 정산 기준은 클릭 시 해당 카드를 열고, 다시 누르면 접는다. (클럽 상태 문구 `admin-start-club-status`·`updateAdminStartGuide`는 화면 요소가 없어져 v1.7.189에 코드도 삭제)
- **PWA 업데이트 배너**: `reg.waiting` 직접 확인 후 500ms 내 강제 reload
- **전 화면 모바일 레이아웃(v1.6.264)**: 헤더·탭·입력 폼·클럽 관리·모달·차트까지 모바일 폭에서 가로 넘침이 생기지 않도록 공통 반응형 규칙을 적용한다. 정산 요약 표는 인라인 화면과 팝업 모두 항목명이 보이는 세로 정보 카드로 표시하며, 날짜 수정·참석자 명단·엑셀 다시 받기 동작은 유지한다.
- **관리자 이력 렌더링(v1.6.268)**: 클럽별 사용 요약이 유일한 현재 렌더링 경로이며, 구형 월별 카드 렌더러를 다시 추가하거나 이중 렌더링하지 않는다.

---

- **부분 모듈 구조(v1.7.48~70)**: `index.html`이 `js/calc-locked.js` → `js/club-year-ledger.js`(v1.7.159 연도별 누적 저장) → `js/settlement-history.js` → `js/ui-modals.js` → `js/changelog-data.js` → `app.js` → `js/state-audit.js` → `js/state-storage.js` → `js/state-clubs.js` → `js/state-entry.js` → `js/state-render.js` → `js/directory.js` → `js/regular-members.js` → `js/email-report.js` → `js/charts.js` →
  `js/excel-settlement.js` → `js/excel-images.js` → `js/report-yearend-ppt.js` → `js/report-interim.js` → `js/report-club-history-excel.js` → `js/export-reports.js` → `js/admin-clubs.js` → `js/admin-dashboard.js` → `js/admin-users-audit.js` → `js/auth-firebase.js` → `js/legacy-cleanup.js` → `js/new-auth.js` → `js/rules-manager.js` → `js/selfpay-splitter.js` 순서(`defer`)로 로드한다. (실제 순서의 기준은 `index.html`, init-*.js 는 `app.js` 바로 앞)
  - `js/calc-locked.js`: 정산 계산·검증(⛔ CALCULATION_LOCKED) / `js/settlement-history.js`: 정산 이력 유틸(`extractValidGlobalHistory`, `MediaStoragePolicy`) 및 수정·확정·중복체크(`window.__installSettlementHistory`) / `js/directory.js`: 전사원 명부(`settlements/000000/directory` 개별 키 단위 원자적 sync·병합) / `js/regular-members.js`: 클럽별 연도별 정회원 관리(`yearlyClubRegistry/{연도}/{clubId}/regularMembers`) / `js/email-report.js`: 이메일 보고서 생성·발송 및 파일 공유/다운로드(`window.__installEmailReport`) / `js/charts.js`: 대시보드 차트(`window.__ChartBridge`)
  - `js/excel-settlement.js`: ⛔ 정산서 셀 매핑 `AppState.generateExcelFile`·`setCellValue` (v1.7.113 분리, CALCULATION_LOCKED)
  - `js/excel-images.js`: xlsx 사진·영수증 삽입 `embedImagesIntoXlsx` (v1.7.114)
  - `js/report-yearend-ppt.js` / `js/report-interim.js` / `js/report-club-history-excel.js`: 연간 결산 PPT / 중간 결산 / 클럽별 정산이력 엑셀 (v1.7.114, 각각 `window.__install*` 설치 함수)
  - `js/export-reports.js`: 위 3개 모듈을 원래 순서(PPT → 중간 결산 → 클럽 엑셀)대로 설치하는 진입점 `window.__installExportReports`
    (`window.__installExportReports(bridge)`를 app.js 원래 위치에서 호출)
  - `js/admin-clubs.js`: `renderClubManagement` 등 클럽 관리 UI (`window.__installAdminClubs(bridge)`, `B.historyLoaded`/`B.lastHistoryList`는 app.js 클로저 실시간 getter)
  - `js/admin-dashboard.js`: `renderAdminDashboard`·사용 요약·연도 전환(`selectQueryYear`)·이력 조회(`renderAdminHistory`)·`window.__ChartBridge` (`window.__installAdminDashboard`)
  - `js/admin-users-audit.js`: 감사 로그 조회·필터링, 가입 회원 권한/정보 수정·삭제, 요청사항 렌더링 (`window.__installAdminUsersAudit`)
  - `js/ui-modals.js`: 공통 모달(`showConfirmModal`, `showAlertModal`, `showEditModal`, `showPrizeModal`), 규정 안내 모달, 전역 툴팁, 이미지 압축 유틸리티
  - **로그인 모듈 (v1.7.178~, 3개 파일)** — 흐름: `new-auth.js` 로그인 성공 → `bridgeToPin` → `window.__loginWithPin(pin)` → `AppState.loadFromFirebase(pin)`
    - `js/new-auth.js`: 로그인 화면 전체 — 이메일·비밀번호 로그인(`Persistence.NONE`, 자동 로그인 없음), 기존 PIN 계정 전환(메일 인증 필수), 신규 가입(사번 중복 차단), 메일 인증, 비밀번호 재설정
    - `js/auth-firebase.js`: 로그인 성공 후 PIN 기록으로 데이터 불러오기(`loadFromFirebase`)·화면 전환·관리자 모드(`setAdminMode`, `syncHeaderAdminButton`)·로그아웃, Firebase 공유 데이터 실시간 연결(`loadClubRegistry`, `loadGlobalSettings`)
    - `js/legacy-cleanup.js`: 계정 전환 기한(`LEGACY_DEADLINE`) 판정 · 기한 지난 미전환 PIN 계정 정리(관리자 버튼)
    - **회원 번호(v1.7.190)**: 기존 회원 = PIN(6자리), 신규 가입 회원 = `'E' + 사번`(`users/E2531`, `settlements/E2531`) — PIN과 겹치지 않게 `E`를 붙이고 **화면·로그에는 `E` 없이 사번만**(`formatMemberKey`, js/ui-modals.js). 연결은 `new-auth.js linkEmployeeRecord`(① employeeIndex 점유 → ② `users/{uid}.migratedFrom` → ③ `users/E{사번}` 생성, 단계 순서 바꾸지 말 것 — 규칙이 앞 단계 결과를 확인함). 예전에 가입만 해 둔 회원은 다음 로그인 때 `bridgeToPin`이 이어서 연결. "6자리 숫자 = PIN 회원" 판정(`legacy-cleanup.js isPinKey`, 회원 목록 전환 배지 등)은 E 번호를 자동 제외하므로 E 접두어를 없애지 말 것
    - 회원 삭제(v1.7.192~193, `deleteAdminUser`): 이메일 계정과 연결된 회원은 회원 기록·개인 저장 삭제 + 로그인 계정 기록 `status: removed`(+ 사번 회원은 `employeeIndex` 해제)를 한 번에 저장. removed 표시를 빼면 다음 로그인 때 `linkEmployeeRecord`가 회원 기록을 다시 만들어 삭제가 무효가 됨. 재가입은 [신규 가입]으로만 (같은 메일이면 기존 메일 계정에 로그인해 이어서 진행, 규칙은 removed 계정 기록만 덮어쓰기 허용)
    - 가입 회원 관리 [수정]의 PIN 변경은 아직 전환하지 않은 PIN 회원만 (전환 완료 회원은 로그인 연결이 끊김, v1.7.190)
    - **개인정보 동의서(v1.7.191, v2)**: 문구는 `new-auth.js` `CONSENT` 한 곳에서 관리해 전환·가입 두 화면(`[data-consent-box]`)에 똑같이 채운다 — HTML에 문구를 따로 적지 말 것. 동의 기록은 `users/{uid}/consent`(버전·문구 지문·서버 시각, 규칙이 필수 검사) + 작업 로그 "개인정보 수집 동의". 문구를 바꾸면 `CONSENT.version`을 올리고 `node tools/consent-hash.js`로 `개인정보_동의서_{버전}.md` 원문을 남길 것 (예전 동의 증명용, 기존 파일 삭제 금지)
  - `js/rules-manager.js`: 연도별 정산 구간·비율·한도 설정(`getRulesForYear`, `saveGlobalRules`, `updateRules`, `resetRules`, 직전 연도 자동 승계)
  - `js/state-*.js` (v1.7.115): `app.js`의 `AppState` 메서드를 성격별로 분리해 `Object.assign(AppState, {...})`로 붙인다 — 메서드 본문은 그대로.
    `state-audit`(권한·감사 로그) / `state-storage`(load·save·첨부 용량) / `state-clubs`(클럽·예산·`getClubUsedBudget`·`loadClubHistory`) /
    `state-entry`(비용 항목·참석자·`addAttendee`·`clearClubData`) / `state-render`(`render`·`updateClubBudgetProgress`·`escapeHtml`).
    상태값(속성)은 `app.js`의 `AppState` 정의에 남는다. **반드시 `app.js` 바로 뒤, `js/directory.js` 앞에 로드** — 명부 모듈이 덮어쓰는 순서 유지.
  - `js/changelog-data.js`: 업데이트 내역 모달 데이터(`window.APP_CHANGELOG`) — `app.js`보다 먼저 로드 (v1.7.112)
  - `js/init-core.js` / `js/init-settings.js` (v1.7.119): `app.js` DOMContentLoaded 시작 블록 중 초기화(`window.__initCore()`, v1.7.178 PIN 키패드 위임 제거)와 설정 패널·Google 웹훅(`window.__initSettings()`)을 분리. 실행 순서·본문 동일, `index.html` `app.js` 바로 앞에 로드
  - `js/init-settlement-actions.js` (v1.7.121): `app.js` DOMContentLoaded 중 정산 확정·엑셀·이메일 보고서 액션 구역 분리 (`window.__initSettlementActions()`). 공유 변수 0개 구역, 본문 동일, `index.html` 에서 init-settings 다음에 로드
  - `js/init-attendees.js` (v1.7.126): `app.js` DOMContentLoaded 중 참석자 입력·자동완성·전사원 명부 검색·종전 참석자 불러오기 구역 분리 (`window.__initAttendees()`). 바깥 공유 변수 없음, `index.html` 에서 init-settlement-actions 다음에 로드
  - `js/init-expense-form.js` (v1.7.128): `app.js` DOMContentLoaded 중 비용 항목 입력 폼(추가·수정·카드 분담·영수증·자동 계산) 구역 분리 (`window.__initExpenseForm({ syncPrizeTotalFromItems })`). 바깥 함수는 인자로 전달, `index.html` 에서 init-attendees 다음에 로드
  - `js/init-club-extras.js` (v1.7.132): `app.js` DOMContentLoaded 중 입력 폼 부가 기능(비고 드롭다운, 금액 콤마, 설정 패널 초기값, datalist) 분리 (`window.__initClubExtras()`, `setSettingsFormValues` 반환). 바깥 공유 변수 없음, `index.html` 에서 init-expense-form 다음에 로드
  - `js/init-club-form.js` (v1.7.133): `app.js` DOMContentLoaded 중 클럽 선택 드롭다운·새 클럽 등록·클럽 레지스트리 콜백·입력 폼 초기값 분리 (`window.__initClubForm(ctx)`). 바깥 변수(`lastHistoryList`, `setSettingsFormValues`, `setAdminRulesFormValues`)는 getter 로 전달, `index.html` 에서 init-club-extras 다음에 로드
  - `js/init-photo-feedback.js` (v1.7.142): `app.js` DOMContentLoaded 중 행사 사진·영수증 업로드, 요청사항 모달·알림 팝업, 관리자 카드 접기 구역 분리 (`window.__initPhotoFeedback(ctx)`). 바깥 함수는 getter 로 전달, `seenFeedbackKeys`·`feedbackPopupQueue`·`showNextFeedbackPopup` 은 반환. `index.html` 에서 init-club-form 다음에 로드
  - `js/init-admin-rest.js` (v1.7.143): `app.js` DOMContentLoaded 의 마지막 구역(로그인 화면 바인딩·관리자 이력 보기·클럽 관리/대시보드 연결·예산 추가 팝업 등) 분리 (`window.__initAdminRest(ctx)`). 관리자 이력 상태 변수(`lastHistoryList` 등)는 app.js 에 남기고 getter/setter 로 전달. 반환: `renderAdminDashboard`, `renderClubFilters`, `syncHeaderAdminButton` (v1.7.178 PIN 키패드 `handlePinKeyPress` 제거). `index.html` 에서 init-photo-feedback 다음에 로드
  - `js/selfpay-splitter.js`: 자부담 정산기(인원별 분담·대납·룰렛) 전용 모듈 (v1.7.88~)
  - **화면 스타일(v1.7.116)**: 예전 `style.css`를 `css/01-…` ~ `css/09-…` 9개 파일로 순서 그대로 분할 — 순서대로 이어 붙이면 예전 파일과 동일.
    CSS는 뒤에 오는 규칙이 이기므로 **`index.html`의 01→09 로드 순서를 절대 바꾸지 말 것**. 새 규칙은 해당 화면 파일 끝에 추가.
    (01 토글·감사로그 / 02 기본·레이아웃 / 03 설정·명부·클럽표 / 04 정산 화면 / 05 로그인·관리자·차트 / 06 라이트 테마 / 07 자부담 정산기 / 08 모달·팝업 / 09 모바일·와이드·기타)
  - 새 JS·CSS 파일 추가 시 `index.html` 태그 + `sw.js` `ASSETS` 둘 다 등록할 것.

## 6. 참고 문서 목록

- [`CALCULATION_SPEC.md`](CALCULATION_SPEC.md) — 계산식/엑셀 매핑 "변경 금지 기준" 문서 (최우선 참조)
- [`계산식_명세서.md`](계산식_명세서.md) — 계산식 + 명부 카운트 관리 설명 (한국어 상세본)
- [`PERMISSIONS.md`](PERMISSIONS.md) — 권한별 가능/불가 기능 정리
- [`CHANGES.md`](CHANGES.md) — 버전별 변경 이력
- [`CODE_REVIEW.md`](CODE_REVIEW.md) — **매 작업 시작 전 필독**: v1.6.201 검증 결과, 재수정 금지 항목 상세, 승인된 백로그(사용자 명시 요청 시에만 착수)
- [`ADMIN_DASHBOARD_UX_NOTES.md`](ADMIN_DASHBOARD_UX_NOTES.md) — 관리자 첫 화면 UX 진단과 적용한 개선 기록

현재 버전: **v1.7.194** (`sw.js` `APP_VERSION`)

---

## 7. UI/UX 자동 개선 및 Playwright 검수 규칙

- UI/UX, 레이아웃, 대시보드, 차트, CSS, 스타일, 컴포넌트 디자인 관련 작업은 사용자가 스킬명을 별도로
  지정하지 않아도 `redesign-existing-projects` 원칙을 자동 적용한다.
- 기존 기술 스택과 스타일링 방식을 유지하고, 사용자가 명시적으로 전체 리디자인을 요청하지 않는 한
  현재 화면 구조와 기존 기능을 보존한다.
- 일부 영역에 대한 수정 요청을 전체 화면 재설계로 확대하지 않는다. 변경은 요청 범위 안에서 작고 검토
  가능하게 유지한다.
- UI 코드를 변경한 작업은 완료 보고 전에 반드시 Playwright MCP로 실제 화면을 검수한다.
- 가능하면 PC 화면을 1920x1080과 1440x900 해상도에서 각각 확인한다. 모바일 화면에 영향을 주는 변경은
  대표 모바일 뷰포트도 함께 확인한다.
- 검수 시 요소 누락, 텍스트 잘림, 차트 잘림, 요소 겹침, 정렬, 여백, 색상 일관성, 반응형 동작 및 기존
  기능 손상 여부를 확인한다.
- 검수에서 문제가 발견되면 완료 보고 전에 수정하고 동일 화면을 Playwright로 다시 검수한다.
- Playwright 검수가 기술적으로 불가능할 때만 생략할 수 있으며, 그 사유와 미검수 범위를 최종 보고에
  명확히 기록한다.
- 동일한 데이터 항목은 모든 차트에서 동일한 색상을 사용한다. 색상 매핑은 가능한 한 중앙 디자인 토큰,
  `getClubColorMap()`/`clubColorFor()` 같은 공통 함수 또는 공통 상수로 관리하고 차트별 로컬 팔레트로
  중복 정의하지 않는다.

---

## 8. PPTX / PDF 문서 제작 규칙

- 설명회 발표자료, 사용자/관리자 매뉴얼, 연간 결산 보고서 등 **모든 PPTX/PDF 문서는 첫 페이지(표지)를 포함한 전체 페이지를 100% 라이트 테마(`F8FAFC` / `FFFFFF`)로 통일**하여 생성한다. 표지만 Dark 테마(`0A192F` / `0F172A` 등)로 분리 작성하지 않는다.

