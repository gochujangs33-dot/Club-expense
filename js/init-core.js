// ============================================================
// js/init-core.js — 앱 시작 초기화 (DOMContentLoaded 중 A 구역)
// ============================================================
// v1.7.119: app.js 에서 분리. 실행 순서·코드 본문은 원래와 동일.
//   - 인증/규칙 상태 장착, 정산 초기화 버튼, 정산일 기본값, 로컬 상태 로드, 전사원 명부 자동 등록
//   - v1.7.178: PIN 로그인 화면 삭제로 PIN 키패드 위임 등록 제거

window.__initCore = function () {
    // Firebase 인증·권한 리스너·공유 로더 장착 (js/auth-firebase.js, v1.7.69)
    if (typeof window.__installAuthFirebaseState === 'function') {
        window.__installAuthFirebaseState(AppState);
    }
    // 연도별 정산 구간·비율 설정 상태 메서드 장착 (js/rules-manager.js, v1.7.70)
    if (typeof window.__installRulesState === 'function') {
        window.__installRulesState(AppState);
    }

    // 언어 설정 초기 적용
    if (typeof applyTranslations === 'function') applyTranslations();


    // 현재 정산 초기화 버튼
    const resetSessionBtn = document.getElementById('reset-session-btn');
    const resetSessionModal = document.getElementById('reset-session-modal');
    const resetSessionConfirmBtn = document.getElementById('reset-session-confirm-btn');
    const resetSessionCancelBtn = document.getElementById('reset-session-cancel-btn');
    if (resetSessionBtn && resetSessionModal) {
        resetSessionBtn.addEventListener('click', () => resetSessionModal.classList.remove('hidden'));
        resetSessionCancelBtn.addEventListener('click', () => resetSessionModal.classList.add('hidden'));
        resetSessionModal.addEventListener('click', (e) => {
            if (e.target === resetSessionModal) resetSessionModal.classList.add('hidden');
        });
        resetSessionConfirmBtn.addEventListener('click', () => {
            resetSessionModal.classList.add('hidden');
            resetSettlementSession();
        });
    }

    // 정산 날짜 입력 필드 오늘 날짜로 초기화
    const settleDateEl = document.getElementById('settlement-date-input');
    if (settleDateEl) settleDateEl.value = formatLocalDateYMD();
    if (typeof window._onSettleDateReset === 'function') window._onSettleDateReset();

    // Load state from local storage
    AppState.load();

    // 번들된 전사원 데이터 중 아직 명부에 없는 사람을 자동 등록
    fetch('./lib/employee_directory.json?_=' + Date.now(), { cache: 'no-store' })
        .then(res => res.json())
        .then(list => AppState.bulkImportDirectory(list))
        .catch(err => console.error("전사원 명부 자동 등록 실패:", err));
};
