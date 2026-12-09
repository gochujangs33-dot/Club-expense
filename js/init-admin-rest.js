// ============================================================
// js/init-admin-rest.js — 관리자 대시보드·정산 이력·회원 권한 연결 및 로그인 화면 마무리 (DOMContentLoaded 마지막 구역)
// ============================================================
// v1.7.143: app.js 에서 분리. 실행 순서·코드 본문은 원래와 동일.
//   - PIN 로그인 화면 바인딩, 회원가입 전환, 관리자 이력 보기 모드, 클럽 관리·대시보드 연결, 클럽 예산 추가 팝업 연결 등
//   - 바깥 변수는 ctx 의 getter/setter 로 받는다 (읽기·대입 모두 원래 변수와 같은 값을 사용)
//   - 관리자 이력 상태(lastHistoryList 등)는 app.js 에 남기고, 모듈 호출 직전에 선언한다.

window.__initAdminRest = function (ctx) {
    // 로그인 상태 표시·권한 전환·오프라인 전환 UI는 js/auth-firebase.js 로 분리됨 (v1.7.69, PIN 화면은 v1.7.178 삭제)
    const {
        syncHeaderAdminButton,
        switchToOfflineMode
    } = window.__installAuthFirebaseUI({
        get firebaseDb() { return firebaseDb; },
        get memberInput() { return ctx.memberInput; },
        get prizeInput() { return ctx.prizeInput; },
        setSettingsFormValues: (...args) => typeof ctx.setSettingsFormValues === 'function' && ctx.setSettingsFormValues(...args),
        setAdminRulesFormValues: (...args) => typeof ctx.setAdminRulesFormValues === 'function' && ctx.setAdminRulesFormValues(...args),
        renderClubOptions: (...args) => typeof ctx.renderClubOptions === 'function' && ctx.renderClubOptions(...args),
        renderAdminDashboard: (...args) => typeof renderAdminDashboard === 'function' && renderAdminDashboard(...args),
        showNextFeedbackPopup: (...args) => typeof ctx.showNextFeedbackPopup === 'function' && ctx.showNextFeedbackPopup(...args),
        get seenFeedbackKeys() { return ctx.seenFeedbackKeys; },
        get feedbackPopupQueue() { return ctx.feedbackPopupQueue; }
    });

    // v1.7.178: PIN 로그인 화면의 '회원 등록' 전환·PIN 신규 등록은 삭제 — 신규 가입은 이메일 로그인 화면(js/new-auth.js)에서만 한다.

    // 변경이력 모달
    // 업데이트 내역 데이터는 js/changelog-data.js (window.APP_CHANGELOG) 에서 관리한다.
    const CHANGELOG = Array.isArray(window.APP_CHANGELOG) ? window.APP_CHANGELOG : [];

    (function initChangelog() {
        const overlay = document.getElementById('changelog-modal-overlay');
        const content = document.getElementById('changelog-content');
        const closeBtn = document.getElementById('changelog-close-btn');
        const verEl    = document.getElementById('app-version-info');
        if (!overlay || !content || !verEl) return;

        // 버전 표시를 app.js에 내장된 값으로 즉시 업데이트 (localStorage/SW 메시지 의존 제거)
        verEl.textContent = `v${APP_VERSION}  ·  ${APP_VERSION_DATE} 업데이트`;

        function openChangelog() {
            // 날짜별로 그룹핑 (같은 날 여러 버전 → 한 블록으로)
            const groups = [];
            const seen = {};
            for (const entry of CHANGELOG) {
                if (!seen[entry.date]) {
                    seen[entry.date] = { date: entry.date, versions: [], items: [] };
                    groups.push(seen[entry.date]);
                }
                seen[entry.date].versions.push(entry.ver);
                seen[entry.date].items.push(...entry.items);
            }

            content.innerHTML = groups.map(g => {
                const vRange = g.versions.length === 1
                    ? `v${g.versions[0]}`
                    : `v${g.versions[g.versions.length - 1]} ~ v${g.versions[0]}`;
                return `
                <div style="margin-bottom:1rem; padding-bottom:1rem; border-bottom:1px solid rgba(139,92,246,0.15);">
                    <div style="display:flex; align-items:baseline; gap:0.5rem; margin-bottom:0.35rem; flex-wrap:wrap;">
                        <span class="changelog-date" style="font-size:0.8rem; font-weight:700;">${g.date}</span>
                        <span class="changelog-vrange" style="font-size:0.75rem;">${vRange}</span>
                    </div>
                    <ul style="margin:0; padding-left:1.1rem; display:flex; flex-direction:column; gap:0.2rem;">
                        ${g.items.map(i => `<li class="changelog-item" style="font-size:0.78rem; line-height:1.45;">${i}</li>`).join('')}
                    </ul>
                </div>`;
            }).join('');
            overlay.style.display = 'flex';
        }

        verEl.addEventListener('click', openChangelog);
        closeBtn.addEventListener('click', () => { overlay.style.display = 'none'; });
        overlay.addEventListener('click', e => { if (e.target === overlay) overlay.style.display = 'none'; });
    })();

    // 앱 캐시 초기화 — 구버전 캐시 강제 삭제 후 최신 버전 재로드 (1회 클릭으로 완료)
    const clearCacheBtn = document.getElementById('clear-cache-btn');
    if (clearCacheBtn) {
        clearCacheBtn.addEventListener('click', async () => {
            clearCacheBtn.textContent = '초기화 중...';
            clearCacheBtn.disabled = true;
            // 리로드 후 SW_UPDATED 배너를 자동 억제하기 위한 플래그
            sessionStorage.setItem('cache_just_cleared', '1');
            try {
                if ('serviceWorker' in navigator) {
                    const regs = await navigator.serviceWorker.getRegistrations();
                    // 대기 중인 워커가 있으면 skipWaiting 먼저 호출
                    regs.forEach(r => { if (r.waiting) r.waiting.postMessage({ action: 'skipWaiting' }); });
                    await Promise.all(regs.map(r => r.unregister()));
                }
                if ('caches' in window) {
                    const keys = await caches.keys();
                    await Promise.all(keys.map(k => caches.delete(k)));
                }
            } catch (e) { /* ignore */ }
            // cache-busting 쿼리로 브라우저 HTTP 캐시까지 우회하여 최신 버전 강제 로드
            const url = new URL(window.location.href);
            url.searchParams.set('_cb', Date.now());
            window.location.replace(url.href);
        });
    }

    // Admin Dashboard Statistics and Searching
    const adminUserSelect = document.getElementById('admin-user-select');
    if (adminUserSelect) {
        adminUserSelect.addEventListener('change', () => {
            renderAdminHistory(ctx.lastHistoryList);
        });
    }

    const adminClubSelect = document.getElementById('admin-club-select');
    if (adminClubSelect) {
        adminClubSelect.addEventListener('change', () => {
            renderAdminHistory(ctx.lastHistoryList);
        });
    }

    const detailModeBtn = document.getElementById('admin-history-mode-detail-btn');
    const weekdayModeBtn = document.getElementById('admin-history-mode-weekday-btn');
    if (detailModeBtn && weekdayModeBtn) {
        detailModeBtn.addEventListener('click', () => {
            ctx.adminHistoryViewMode = 'detail';
            detailModeBtn.classList.add('active');
            weekdayModeBtn.classList.remove('active');
            renderAdminHistory(ctx.lastHistoryList);
        });
        weekdayModeBtn.addEventListener('click', () => {
            ctx.adminHistoryViewMode = 'weekday';
            weekdayModeBtn.classList.add('active');
            detailModeBtn.classList.remove('active');
            renderAdminHistory(ctx.lastHistoryList);
        });
    }

    // 가입 회원 권한·수정·삭제 및 요청사항 목록 렌더링은 js/admin-users-audit.js 로 분리됨 (v1.7.67)

    // ── 클럽 관리 · 대시보드 공유 상태 (js/admin-dashboard.js · js/admin-clubs.js 연동) ──

    // 날짜 선택 직후 같은 클럽에 이미 등록된 정산 이력이 있는지 관리자 DB(globalHistory) 기준으로 즉시 확인해 팝업으로 안내한다.
    // 수정 중인 이력 자신은 제외하므로 기존 날짜를 그대로 유지해도 경고가 뜨지 않는다.
    const settlementDateInputForDuplicateCheck = document.getElementById('settlement-date-input');
    if (settlementDateInputForDuplicateCheck) {
        let _lastDuplicateCheckToken = 0;
        const handleDateDuplicateCheck = async (event) => {
            const selectedDate = event?.detail?.date || settlementDateInputForDuplicateCheck.value;
            if (!AppState.isLoggedIn || !selectedDate || (!AppState.clubId && !AppState.clubName)) return;
            const token = ++_lastDuplicateCheckToken;
            const clubKey = `${AppState.clubId || ''}|${AppState.clubName || ''}`;
            const duplicate = await AppState.checkDuplicateSettlement(AppState.clubId, AppState.clubName, selectedDate);
            if (token !== _lastDuplicateCheckToken) return;
            // 관리자 DB 실시간 조회 결과도 날짜 아래 표시에 반영 (다른 사람이 방금 입력한 이력 포함, v1.7.159)
            AppState._dbDuplicateHint = { date: String(selectedDate).slice(0, 10), clubKey, duplicate: duplicate || null };
            AppState.updateSettlementDateDupHint?.();
            if (!duplicate) return;
            AppState.showDuplicateSettlementAlert(duplicate);
        };
        settlementDateInputForDuplicateCheck.addEventListener('settlement-date-selected', handleDateDuplicateCheck);
        settlementDateInputForDuplicateCheck.addEventListener('change', handleDateDuplicateCheck);
    }

    // 달력에 같은 클럽 정산이력이 있는 날짜 표시용 (index.html 달력 renderGrid 에서 호출, v1.7.159)
    window._getSettledDatesForCalendar = () => (
        typeof AppState.getSettledDatesForCurrentClub === 'function' ? AppState.getSettledDatesForCurrentClub() : null
    );
    // 정산 날짜가 바뀌면 정산 날짜 연도 기준 잔여 예산·날짜 중복 표시를 다시 계산 (v1.7.159)
    // (오프라인 정산도 연도별 잔여 예산이 바뀌므로 로그인 여부와 관계없이 다시 그린다)
    window._onSettleDateUpdated = () => {
        AppState.render();
    };

    // 관리자 대시보드·사용 요약·연도 전환·이력 조회 UI는 js/admin-dashboard.js 로 분리됨 (v1.7.66)
    const {
        renderAdminDashboard,
        updateAdminStartGuide,
        renderClubFilters,
        renderAdminHistory
    } = window.__installAdminDashboard({
        get firebaseDb() { return firebaseDb; },
        get lastHistoryList() { return ctx.lastHistoryList; },
        set lastHistoryList(v) { ctx.lastHistoryList = v; },
        get historyLoaded() { return ctx.historyLoaded; },
        set historyLoaded(v) { ctx.historyLoaded = v; },
        get cachedDeletedIds() { return ctx.cachedDeletedIds; },
        set cachedDeletedIds(v) { ctx.cachedDeletedIds = v; },
        get selectedOverallClubs() { return ctx.selectedOverallClubs; },
        set selectedOverallClubs(v) { ctx.selectedOverallClubs = v; },
        get _selectedQueryYear() { return _selectedQueryYear; },
        set _selectedQueryYear(v) { _selectedQueryYear = v; },
        get adminHistoryViewMode() { return ctx.adminHistoryViewMode; },
        renderFeedbackList: ctx.renderFeedbackList,
        getRoleBadgeHtml: ctx.getRoleBadgeHtml,
        changeAdminUserRole: ctx.changeAdminUserRole,
        editAdminUser: ctx.editAdminUser,
        deleteAdminUser: ctx.deleteAdminUser
    });

    // 클럽 관리 UI는 js/admin-clubs.js 로 분리됨 (v1.7.49) — 원래 위치에서 동일 시점에 초기화
    window.__installAdminClubs({
        get historyLoaded() { return ctx.historyLoaded; },
        get lastHistoryList() { return ctx.lastHistoryList; },
        renderClubFilters,
        updateAdminStartGuide
    });

    // 만약 Firebase DB가 초기화되어 있지 않으면 로그인 버튼 숨기고 기본 오프라인 모드로 설정
    // (로그인 화면 표시는 js/new-auth.js 가 담당 — v1.7.178 PIN 로그인 화면 삭제)
    if (!firebaseDb) {
        switchToOfflineMode();
    }
    return { renderAdminDashboard, renderClubFilters, syncHeaderAdminButton };
};
