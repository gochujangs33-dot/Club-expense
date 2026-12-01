// ============================================================
// js/init-attendees.js — 참석자 입력 · 전사원 명부 UI (DOMContentLoaded 중 D 구역)
// ============================================================
// v1.7.126: app.js 에서 분리. 실행 순서·코드 본문은 원래와 동일.
//   - 참석자 자동완성·추가/수정/삭제, 명부 추가·검색, 참석자 비우기, 종전 참석자 불러오기

window.__initAttendees = function () {
    // Attendee autocomplete — 커스텀 드롭다운 (동명이인 사번 선택 지원)
    const attendeeNameInput = document.getElementById('attendee-name-input');
    const attendeeIdInput = document.getElementById('attendee-id-input');
    const attendeeDropdown = document.getElementById('attendee-name-dropdown');

    function hideAttendeeDropdown() {
        if (attendeeDropdown) attendeeDropdown.classList.add('hidden');
    }

    // 동명이인 사번 선택 팝업
    function showEmpIdPickerPopup(name, entries, onSelect) {
        const existing = document.getElementById('emp-id-picker-popup');
        if (existing) existing.remove();

        const overlay = document.createElement('div');
        overlay.id = 'emp-id-picker-popup';
        overlay.className = 'emp-picker-overlay';

        const box = document.createElement('div');
        box.className = 'emp-picker-box';

        const title = document.createElement('p');
        title.className = 'emp-picker-title';
        title.textContent = `"${name}" 동명이인 — 사번을 선택하세요`;
        box.appendChild(title);

        let defaultEntry = null;
        let defaultRecentTime = -1;
        const enriched = entries.map(entry => {
            const recent = AppState.getRecentClubAttendance(entry.id);
            if (recent) {
                const t = new Date(recent.dateStr || 0).getTime() || 0;
                if (!defaultEntry || t >= defaultRecentTime) {
                    defaultEntry = entry;
                    defaultRecentTime = t;
                }
            }
            return { entry, recent };
        });
        if (!defaultEntry && entries.length > 0) defaultEntry = entries[0];

        const closePopup = () => {
            document.removeEventListener('keydown', handlePickerKeydown, true);
            overlay.remove();
        };

        const handlePickerKeydown = (e) => {
            if (!document.body.contains(overlay)) {
                document.removeEventListener('keydown', handlePickerKeydown, true);
                return;
            }
            if (e.key === 'Enter') {
                if (e.isComposing) return;
                e.preventDefault();
                e.stopPropagation();
                if (typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation();
                if (defaultEntry) {
                    closePopup();
                    onSelect(defaultEntry, { viaEnter: true });
                }
            } else if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                closePopup();
            }
        };
        document.addEventListener('keydown', handlePickerKeydown, true);

        enriched.forEach(({ entry, recent }) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            const isDefaultTarget = defaultEntry && entry.id === defaultEntry.id;
            btn.className = `emp-picker-btn ${recent ? 'is-recent' : ''} ${isDefaultTarget ? 'is-default-enter' : ''}`.trim();
            const recentBadge = recent
                ? `<span class="emp-picker-recent-badge">✅ 이 클럽 최근 참석 (${AppState.escapeHtml(recent.dateStr)})${isDefaultTarget ? ' · ⏎ Enter' : ''}</span>`
                : '';
            btn.innerHTML = `<span class="emp-picker-name">${AppState.escapeHtml(entry.name)}</span><span class="emp-picker-id">EMP ID: ${AppState.escapeHtml(entry.id)}</span>${recentBadge}`;
            btn.addEventListener('click', () => { closePopup(); onSelect(entry, { viaEnter: false }); });
            box.appendChild(btn);
        });

        const cancelBtn = document.createElement('button');
        cancelBtn.type = 'button';
        cancelBtn.className = 'emp-picker-cancel-btn';
        cancelBtn.textContent = '취소';
        cancelBtn.addEventListener('click', closePopup);
        box.appendChild(cancelBtn);

        overlay.appendChild(box);
        overlay.addEventListener('click', (e) => { if (e.target === overlay) closePopup(); });
        document.body.appendChild(overlay);
    }
    window.showEmpIdPickerPopup = showEmpIdPickerPopup;

    function showAttendeeDropdown(entries) {
        if (!attendeeDropdown) return;
        attendeeDropdown.innerHTML = '';
        entries.forEach(entry => {
            const item = document.createElement('div');
            item.className = 'attendee-dropdown-item';
            const hasDupe = entries.filter(e => e.name === entry.name).length > 1;
            if (hasDupe) {
                // 동명이인 항목 중 이 클럽 최근 참석 이력이 있는 사번을 강조
                const recent = AppState.getRecentClubAttendance(entry.id);
                item.textContent = `${entry.name} (사번: ${entry.id})`;
                if (recent) {
                    item.style.background = 'rgba(52,211,153,0.12)';
                    item.style.borderLeft = '3px solid rgb(52,211,153)';
                    item.title = `이 클럽 최근 참석: ${recent.dateStr}`;
                }
            } else {
                item.textContent = entry.name;
            }
            item.addEventListener('mousedown', (e) => {
                e.preventDefault();
                attendeeNameInput.value = entry.name;
                attendeeIdInput.value = entry.id;
                attendeeIdInput.dataset.autoFilledName = entry.name;
                hideAttendeeDropdown();
            });
            attendeeDropdown.appendChild(item);
        });
        attendeeDropdown.classList.remove('hidden');
    }

    attendeeNameInput.addEventListener('input', () => {
        AppState.clearAttendeeDuplicateHint();
        const query = attendeeNameInput.value.trim();
        if (attendeeIdInput.dataset.autoFilledName && attendeeIdInput.dataset.autoFilledName !== query) {
            attendeeIdInput.value = '';
            delete attendeeIdInput.dataset.autoFilledName;
        }
        if (!query) { hideAttendeeDropdown(); return; }

        const matches = AppState.getAllDirectoryMatches(query);
        if (matches.length === 0) { hideAttendeeDropdown(); return; }

        const exactMatches = matches.filter(m => m.name === query);
        if (exactMatches.length === 1) {
            // 단일 → 사번 자동 입력
            attendeeIdInput.value = exactMatches[0].id;
            attendeeIdInput.dataset.autoFilledName = exactMatches[0].name;
            hideAttendeeDropdown();
            return;
        }
        if (exactMatches.length > 1) {
            // 동명이인 → 팝업 선택
            hideAttendeeDropdown();
            showEmpIdPickerPopup(query, exactMatches, (entry, meta) => {
                attendeeNameInput.value = entry.name;
                attendeeIdInput.value = entry.id;
                attendeeIdInput.dataset.autoFilledName = entry.name;
                if (meta && meta.viaEnter) {
                    trySubmitAttendee();
                }
            });
            return;
        }
        // 부분 일치 → 인라인 드롭다운 제안
        showAttendeeDropdown(matches.slice(0, 8));
    });

    attendeeNameInput.addEventListener('blur', () => {
        setTimeout(hideAttendeeDropdown, 150);
    });

    attendeeIdInput.addEventListener('input', () => {
        delete attendeeIdInput.dataset.autoFilledName;
        AppState.clearAttendeeDuplicateHint();
    });

    function showAttendeeError(msg) {
        const el = document.getElementById('attendee-error-msg');
        if (!el) return;
        el.textContent = msg;
        el.classList.remove('hidden');
        clearTimeout(el._timer);
        el._timer = setTimeout(() => el.classList.add('hidden'), 3500);
    }
    window.showAttendeeError = showAttendeeError;

    function trySubmitAttendee() {
        const name = attendeeNameInput.value.trim();
        const id = attendeeIdInput.value.trim();
        // 클럽을 선택하지 않으면 참석자를 추가할 수 없음 (v1.7.139)
        if (!AppState.clubId && !AppState.clubName) { showAttendeeError('상단에서 먼저 클럽을 선택해 주세요.'); return; }
        if (!name) { showAttendeeError('이름을 입력해 주세요.'); return; }
        if (!id) { showAttendeeError('사번(EMP ID)은 필수입니다.'); return; }

        AppState.addAttendee(name, id);
    }

    // Add Attendee Form submission
    const attendeeForm = document.getElementById('attendee-form');
    attendeeForm.addEventListener('submit', (e) => {
        e.preventDefault();
        trySubmitAttendee();
    });

    // Enter key on each input submits attendee form
    [attendeeNameInput, attendeeIdInput].forEach(input => {
        input.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                trySubmitAttendee();
            }
        });
    });

    // Cancel edit attendee listener
    const cancelEditAttendeeBtn = document.getElementById('cancel-edit-attendee-btn');
    if (cancelEditAttendeeBtn) {
        cancelEditAttendeeBtn.addEventListener('click', () => {
            AppState.cancelEditAttendee();
        });
    }

    // Add Directory database form handlers
    const dirForm = document.getElementById('dir-form');
    const dirNameInput = document.getElementById('dir-name-input');
    const dirIdInput = document.getElementById('dir-id-input');

    function showDirError(msg) {
        const el = document.getElementById('dir-error-msg');
        if (!el) return;
        el.textContent = msg;
        el.classList.remove('hidden');
        clearTimeout(el._timer);
        el._timer = setTimeout(() => el.classList.add('hidden'), 3500);
    }

    const dirExistingIdHint = document.getElementById('dir-existing-id-hint');

    function getExistingIds(name) {
        const entry = AppState.directory[name];
        if (!entry) return [];
        if (typeof entry === 'object' && Array.isArray(entry.ids)) return entry.ids.map(String);
        return [String(typeof entry === 'object' ? entry.id : entry)];
    }

    function updateDirNameHint() {
        const name = dirNameInput.value.trim();
        const currentId = dirIdInput.value.trim();
        const existingIds = name ? getExistingIds(name) : [];

        if (existingIds.length === 1) {
            // 단일 → EMP ID 자동 입력
            if (!currentId) dirIdInput.value = existingIds[0];
            dirExistingIdHint.textContent = `등록된 EMP ID: ${existingIds[0]}`;
            dirExistingIdHint.classList.remove('hidden');
        } else if (existingIds.length > 1) {
            // 동명이인 → 팝업으로 사번 선택 (EMP ID 빈 경우)
            dirExistingIdHint.textContent = `동명이인 ${existingIds.length}명 (EMP ID: ${existingIds.join(', ')})`;
            dirExistingIdHint.classList.remove('hidden');
            if (!currentId) {
                showEmpIdPickerPopup(name, existingIds.map(id => ({ name, id })), (entry) => {
                    dirIdInput.value = entry.id;
                    updateDirNameHint();
                });
            }
        } else {
            dirExistingIdHint.classList.add('hidden');
        }
    }

    function trySubmitDir() {
        const name = dirNameInput.value.trim();
        const id = dirIdInput.value.trim();
        if (!name || !id) return;

        if (AppState.editingDirName === null) {
            const existingIds = getExistingIds(name);
            if (existingIds.includes(id)) {
                showDirError(`이미 동일한 이름과 EMP ID로 등록되어 있습니다: ${name} (${id})`);
                return;
            }
        }
        AppState.addDirectoryEntry(name, id);
        dirExistingIdHint.classList.add('hidden');
    }


    if (dirForm) {
        dirForm.addEventListener('submit', (e) => {
            e.preventDefault();
            trySubmitDir();
        });

        [dirNameInput, dirIdInput].forEach(input => {
            input.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    trySubmitDir();
                }
            });
        });

        dirNameInput.addEventListener('input', updateDirNameHint);
        dirIdInput.addEventListener('input', updateDirNameHint);
    }

    const cancelEditDirBtn = document.getElementById('cancel-edit-dir-btn');
    if (cancelEditDirBtn) {
        cancelEditDirBtn.addEventListener('click', () => {
            AppState.cancelEditDirectory();
        });
    }

    // 전사원 명부 실시간 검색 리스너
    const dirSearchInput = document.getElementById('dir-search-input');
    const dirSearchClearBtn = document.getElementById('dir-search-clear-btn');
    if (dirSearchInput) {
        dirSearchInput.addEventListener('input', (e) => {
            AppState.filterDirectoryList(e.target.value);
        });
        dirSearchInput.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                dirSearchInput.value = '';
                AppState.filterDirectoryList('');
            }
        });
    }
    if (dirSearchClearBtn) {
        dirSearchClearBtn.addEventListener('click', () => {
            if (dirSearchInput) {
                dirSearchInput.value = '';
                dirSearchInput.focus();
            }
            AppState.filterDirectoryList('');
        });
    }

    // Clear attendees handler
    document.getElementById('clear-attendees-btn').addEventListener('click', () => {
        if (AppState.attendees.length > 0) {
            showConfirmModal(t('confirm.clear_all_attendees'), () => {
                AppState.clearAttendees();
            }, null, '전체 비우기 확인', '🗑️');
        }
    });

    // 종전 참석자 불러오기 (버튼 클릭 시 가장 최근 정산 참석자 명단을 현재 명단에 즉시 추가)
    (function initPrevAttendeesLoader() {
        const openBtn = document.getElementById('load-prev-attendees-btn');
        if (!openBtn) return;

        openBtn.addEventListener('click', async () => {
            if (!AppState.clubName && !AppState.clubId) {
                alert('상단에서 먼저 클럽을 선택해 주세요.');
                return;
            }
            const origText = openBtn.textContent;
            openBtn.disabled = true;
            openBtn.textContent = '⏳ 불러오는 중...';

            try {
                if (AppState.firebaseDb && (!AppState.clubHistory || AppState.clubHistory.length === 0)) {
                    await AppState.loadClubHistory();
                }

                const combined = [...(AppState.clubHistory || []), ...(AppState.settlementHistory || [])];
                const byId = new Map();
                combined.forEach(entry => {
                    if (!entry || !Array.isArray(entry.attendees) || entry.attendees.length === 0) return;
                    if (!historyMatchesClub(entry, AppState.clubId, AppState.clubName)) return;
                    const key = String(entry.id || `${entry.settlementDate || entry.date}_${entry.attendees.length}`);
                    if (!byId.has(key)) byId.set(key, entry);
                });

                const sortedEntries = Array.from(byId.values()).sort((a, b) => {
                    const da = String(a.settlementDate || a.date || '');
                    const db = String(b.settlementDate || b.date || '');
                    if (db !== da) return db.localeCompare(da);
                    return (Number(b.id) || 0) - (Number(a.id) || 0);
                });

                if (sortedEntries.length === 0) {
                    alert(`'${AppState.clubName || '선택한 클럽'}'의 종전 정산 참석자 기록이 없습니다.`);
                    return;
                }

                const latestEntry = sortedEntries[0];
                const existingIds = new Set((AppState.attendees || []).map(a => String(a.employeeId || '').trim()).filter(Boolean));
                const existingNames = new Set((AppState.attendees || []).map(a => String(a.name || '').trim()).filter(Boolean));
                const baseId = Date.now();
                let addedCount = 0;

                latestEntry.attendees.forEach((att, seq) => {
                    if (!att || !att.name) return;
                    const name = String(att.name).trim();
                    const empId = String(att.employeeId || '').trim();
                    if ((empId && existingIds.has(empId)) || (!empId && existingNames.has(name))) return;

                    AppState.attendees.push({
                        id: baseId + seq,
                        name,
                        employeeId: empId
                    });
                    if (empId) existingIds.add(empId);
                    existingNames.add(name);
                    addedCount++;
                });

                if (addedCount === 0) {
                    alert('종전 참석자가 이미 모두 현재 명단에 포함되어 있습니다.');
                    return;
                }

                AppState.memberCount = AppState.attendees.length;
                AppState.save();
                AppState.render();
            } finally {
                openBtn.disabled = false;
                openBtn.textContent = origText;
            }
        });
    })();
};
