// ============================================================
// js/init-club-form.js — 클럽 선택 드롭다운 · 입력 폼 초기값 (DOMContentLoaded 중 B·C 구역)
// ============================================================
// v1.7.133: app.js 에서 분리. 실행 순서·코드 본문은 원래와 동일.
//   - 클럽 드롭다운·새 클럽 등록, 클럽 레지스트리 실시간 콜백, 수정 모드 취소, 인원·상품비 입력 초기값
//   - 바깥 변수(lastHistoryList, setSettingsFormValues, setAdminRulesFormValues)는 ctx 의 getter 로 받는다 (읽는 시점의 값을 그대로 사용)
//   - 외부에서 쓰는 변수는 반환하여 app.js 의 같은 위치에서 같은 이름으로 받는다.

window.__initClubForm = function (ctx) {
    // Club name dropdown init
    const clubNameInput = document.getElementById('club-name-select');

    function renderClubOptions() {
        if (!clubNameInput) return;

        // clubId 기준으로 현재 클럽명 갱신 (관리자 이름 변경 반영)
        if (AppState.clubId && AppState.clubRegistry[AppState.clubId]) {
            AppState.clubName = AppState.clubRegistry[AppState.clubId].name;
        }

        const current = AppState.clubName || '';
        const clubs = Object.values(AppState.clubRegistry || {});

        // 현재 선택된 클럽이 레지스트리에 없으면 조용히 초기화만 (팝업 없음)
        // 실제 삭제 감지 및 팝업은 loadClubRegistry의 clubId 기반 로직이 처리
        // — clubId 없는 구버전 데이터 or 이름 변경 직후 타이밍 등에서 오탐 방지
        if (current && !clubs.some(c => c.name === current)) {
            AppState.clubName = '';
            AppState.clubId = '';
            AppState.save();
        }

        clubNameInput.innerHTML = `<option value="">${t('header.club_placeholder')}</option>`;
        clubs.forEach(club => {
            const opt = document.createElement('option');
            opt.value = club.name;
            opt.textContent = club.name + (club.closed?' (운영 종료 · 조회 전용)':'');
            clubNameInput.appendChild(opt);
        });
        const newOpt = document.createElement('option');
        newOpt.value = '__new__';
        newOpt.textContent = t('header.club_new');
        ClubRegions.addOtherClubs(clubNameInput);
        clubNameInput.appendChild(newOpt);
        clubNameInput.value = AppState.clubName || '';
    }

    const newClubInputRow = document.getElementById('new-club-input-row');
    const newClubNameInput = document.getElementById('new-club-name-input');
    const registerNewClubBtn = document.getElementById('register-new-club-btn');
    const cancelNewClubBtn = document.getElementById('cancel-new-club-btn');

    const closeNewClubInput = () => {
        if (newClubNameInput) newClubNameInput.value = '';
        if (newClubInputRow) newClubInputRow.classList.add('hidden');
        if (clubNameInput) clubNameInput.value = AppState.clubName || '';
    };
    if (cancelNewClubBtn) {
        cancelNewClubBtn.addEventListener('click', closeNewClubInput);
    }
    if (newClubNameInput) {
        newClubNameInput.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') closeNewClubInput();
        });
    }

    // 클럽이 삭제/미존재 시 팝업 (window에 등록해 AppState 내부에서도 호출 가능)
    window.showClubNotFoundModal = function() {
        const modal = document.getElementById('club-not-found-modal');
        if (modal) modal.classList.remove('hidden');
    };
    const clubNotFoundOkBtn = document.getElementById('club-not-found-ok-btn');
    if (clubNotFoundOkBtn) {
        clubNotFoundOkBtn.addEventListener('click', () => {
            const modal = document.getElementById('club-not-found-modal');
            if (modal) modal.classList.add('hidden');
        });
    }

    // 클럽 레지스트리 실시간 업데이트 콜백 (loadClubRegistry의 on('value') 리스너에서 호출)
    window._onClubRegistryUpdate = () => {
        renderClubOptions();
        if (typeof renderClubManagement === 'function') renderClubManagement();
        const chartsTab = document.getElementById('tab-charts');
        if (chartsTab && !chartsTab.classList.contains('hidden') && typeof renderAllCharts === 'function') {
            renderAllCharts(ctx.lastHistoryList || []);
        }
    };

    if (clubNameInput) {
        renderClubOptions();
        clubNameInput.addEventListener('change', () => {
            if (clubNameInput.value === '__new__') {
                if (newClubInputRow) newClubInputRow.classList.remove('hidden');
                if (newClubNameInput) newClubNameInput.focus();
                return;
            }
            if (newClubInputRow) newClubInputRow.classList.add('hidden');
            if (AppState.clubName !== clubNameInput.value) {
                const previousClub = { id: AppState.clubId, name: AppState.clubName };
                AppState.clubName = clubNameInput.value;
                const selectedEntry = Object.entries(AppState.clubRegistry || {}).find(([, c]) => c.name === clubNameInput.value);
                AppState.clubId = selectedEntry ? selectedEntry[0] : '';
                // 클럽 전환 시 상품비 누적을 해당 클럽의 확정 누적으로 동기화
                const selectedClub = selectedEntry ? selectedEntry[1] : null;
                AppState.previousPrizeTotal = selectedClub ? (selectedClub.prizeUsed || 0) : 0;
                if (prizeInput) prizeInput.value = formatAmount(AppState.previousPrizeTotal);
                AppState.usedBudget = 0;
                AppState.clubHistory = [];
                // 이전에 유효한 클럽이 지정되어 있었던 경우에만 기존 작업 내용을 정리 (초기 미지정 상태에서 클럽을 최초 선택할 때는 입력한 참석자/내역 보존)
                if (previousClub.name) {
                    AppState.clearClubData(previousClub);
                }
            }
            AppState.syncBudgetFromClub(AppState.clubName);
            AppState.save();
            AppState._saveLastClubForCurrentUser?.();
            ctx.setSettingsFormValues(AppState.rules);
            // 클럽 전환 시 globalHistory에서 전체 이력 로드 → 잔여 예산 즉시 반영
            AppState.loadClubHistory().then(() => AppState.render());
            if (typeof ctx.setAdminRulesFormValues === 'function') ctx.setAdminRulesFormValues(AppState.rules);
        });

        // 이메일 인증 후 loginWithPin에서 클럽 목록을 구독한다.
    }

    if (registerNewClubBtn) {
        registerNewClubBtn.addEventListener('click', () => {
            const name = (newClubNameInput.value || '').trim();
            if (!name) {
                alert(t('alert.enter_club_name'));
                return;
            }
            const _clubNameKey = name.trim().toLowerCase();
            let newClubId = Object.entries(AppState.clubRegistry || {}).find(([, c]) => (c.name || '').trim().toLowerCase() === _clubNameKey)?.[0];
            if (!newClubId) {
                newClubId = 'club_' + Date.now();
                AppState.addOrUpdateClub(newClubId, name, 0);
            }
            const previousClub = { id: AppState.clubId, name: AppState.clubName };
            AppState.clubName = name;
            AppState.clubId = newClubId;
            AppState.clearClubData(previousClub);
            AppState.syncBudgetFromClub(name);
            AppState.save();
            newClubNameInput.value = '';
            newClubInputRow.classList.add('hidden');

            const finish = () => {
                renderClubOptions();
                ctx.setSettingsFormValues(AppState.rules);
            if (typeof ctx.setAdminRulesFormValues === 'function') ctx.setAdminRulesFormValues(AppState.rules);
            };
            if (AppState.firebaseDb) {
                AppState.loadClubRegistry().then(finish);
            } else {
                finish();
            }
        });
    }

    // 관리자 자부담 구간/비율 변경 시 전체 유저 실시간 반영
    window._onGlobalSettingsUpdate = () => {
        if (typeof ctx.setSettingsFormValues === 'function') ctx.setSettingsFormValues(AppState.rules);
        if (typeof ctx.setAdminRulesFormValues === 'function') ctx.setAdminRulesFormValues(AppState.rules);
        AppState.render();
    };
    // 공통 설정은 loadFromFirebase가 회원 연결을 확인한 뒤 구독한다.

    // 수정 완료는 우측 하단 정산 완료 버튼(#send-email-btn)이 수정 모드 시 "수정 완료"로 전환되어 일괄 처리함 (v1.7.56)

    // 수정 모드 취소 버튼
    const editModeCancelBtn = document.getElementById('edit-mode-cancel-btn');
    if (editModeCancelBtn) {
        editModeCancelBtn.addEventListener('click', () => {
            AppState.cancelEditMode();
            resetSettlementSession();
        });
    }

    // Set form input fields default values
    const memberInput = document.getElementById('member-count-input');
    const nonMemberInput = document.getElementById('non-member-count-input');
    const prizeInput = document.getElementById('prev-prize-input');

    memberInput.value = AppState.memberCount;
    if (nonMemberInput) {
        nonMemberInput.value = AppState.nonMemberCount || 0;
        nonMemberInput.addEventListener('input', () => {
            AppState.nonMemberCount = Math.max(0, parseInt(nonMemberInput.value, 10) || 0);
        });
        nonMemberInput.addEventListener('change', () => {
            AppState.nonMemberCount = Math.max(0, parseInt(nonMemberInput.value, 10) || 0);
            nonMemberInput.value = AppState.nonMemberCount;
            AppState.save();
        });
    }
    prizeInput.value = formatAmount(AppState.previousPrizeTotal);
    return { clubNameInput, newClubInputRow, newClubNameInput, registerNewClubBtn, renderClubOptions, memberInput, prizeInput };
};
