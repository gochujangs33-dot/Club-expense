// ============================================================
// js/init-club-extras.js — 입력 폼 부가 기능 (DOMContentLoaded 중 C 구역 일부)
// ============================================================
// v1.7.132: app.js 에서 분리. 실행 순서·코드 본문은 원래와 동일.
//   - 비고(특이사항) 드롭다운·새 항목 추가, 금액 콤마 자동 적용, 설정 패널 초기값, 정산 항목 datalist 렌더링
//   - 바깥과 주고받는 변수 없음. setSettingsFormValues 만 반환하여 기존 위치에서 같은 이름으로 받는다.

window.__initClubExtras = function () {
    // 비고 (특이사항) 드롭다운 + 새 항목 추가
    (function initEventNoteControls() {
        const noteSelect = document.getElementById('event-note-select');
        const newRow = document.getElementById('new-note-input-row');
        const newInput = document.getElementById('new-note-input');
        const addBtn = document.getElementById('add-new-note-btn');
        const cancelBtn = document.getElementById('cancel-new-note-btn');
        if (!noteSelect) return;

        const DEFAULT_NOTES = ['온라인', '가족 행사'];

        const renderNoteOptions = () => {
            const seen = new Set(DEFAULT_NOTES);
            const extras = [];
            (AppState.customNoteOptions || []).forEach(n => {
                const v = String(n || '').trim();
                if (v && !seen.has(v)) {
                    seen.add(v);
                    extras.push(v);
                }
            });
            const currentVal = String(AppState.eventNote || '').trim();
            if (currentVal && !seen.has(currentVal)) {
                seen.add(currentVal);
                extras.push(currentVal);
            }
            const allOptions = [...DEFAULT_NOTES, ...extras];
            noteSelect.innerHTML = `<option value="">선택 안 함 (일반 행사)</option>` +
                allOptions.map(n => `<option value="${AppState.escapeHtml(n)}">${AppState.escapeHtml(n)}</option>`).join('') +
                `<option value="__new__">+ 새 비고 항목 추가</option>`;
            noteSelect.value = currentVal;
        };
        window._renderEventNoteOptions = renderNoteOptions;
        renderNoteOptions();

        const closeNewNote = () => {
            if (newInput) newInput.value = '';
            if (newRow) newRow.classList.add('hidden');
            noteSelect.value = AppState.eventNote || '';
        };

        const submitNewNote = () => {
            const val = (newInput?.value || '').trim();
            if (!val) {
                alert('추가할 비고 항목명을 입력해 주세요.');
                return;
            }
            if (!['온라인', '가족 행사'].includes(val) && !(AppState.customNoteOptions || []).includes(val)) {
                AppState.customNoteOptions = [...(AppState.customNoteOptions || []), val];
                AppState.saveCustomNoteOptions();
            }
            AppState.eventNote = val;
            if (newInput) newInput.value = '';
            if (newRow) newRow.classList.add('hidden');
            renderNoteOptions();
            AppState.save();
        };

        noteSelect.addEventListener('change', () => {
            if (noteSelect.value === '__new__') {
                if (newRow) newRow.classList.remove('hidden');
                if (newInput) newInput.focus();
                return;
            }
            if (newRow) newRow.classList.add('hidden');
            AppState.eventNote = noteSelect.value || '';
            AppState.save();
        });

        if (addBtn) addBtn.addEventListener('click', submitNewNote);
        if (cancelBtn) cancelBtn.addEventListener('click', closeNewNote);
        if (newInput) {
            newInput.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') { e.preventDefault(); submitNewNote(); }
                if (e.key === 'Escape') closeNewNote();
            });
        }
    })();

    // 금액 입력란 1000단위 콤마(,) 자동 적용
    ['expense-amount-input', 'expense-corporate-amount-input',
     'expense-personal-amount-input', 'result-total-self-pay-input',
     'admin-setting-limit1', 'admin-setting-limit2', 'admin-setting-limit3', 'admin-setting-deduction4', 'admin-setting-prize-limit',
     'club-total-budget-input', 'club-budget-form-input'].forEach(id => {
        setupCurrencyInput(document.getElementById(id));
    });

    // Settings panel: init email and save-to-device fields
    const reportEmailInput = document.getElementById('setting-report-email');
    const saveDeviceCheck = document.getElementById('setting-save-device-check');

    // Set settings form input values
    const setSettingsFormValues = () => {
        const emailEl = document.getElementById('setting-report-email');
        const checkEl = document.getElementById('setting-save-device-check');
        if (emailEl) emailEl.value = AppState.reportEmail || '';
        if (checkEl) checkEl.checked = AppState.saveExcelToDevice !== false;
    };
    setSettingsFormValues();

    // Initial Datalist rendering
    AppState.updateDatalist();
    return { setSettingsFormValues };
};
