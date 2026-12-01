// ═══════════════════════════════════════════════════════════════════════
// js/state-entry.js — AppState: 비용 항목 · 참석자 · 전사원 명부 목록 입력/수정 · 클럽 데이터 초기화 (v1.7.115 app.js에서 분리)
//  app.js 의 AppState 객체에 Object.assign 으로 메서드를 붙인다. 메서드 본문은 app.js 시절과 동일하다.
//  index.html 에서 app.js 바로 뒤, js/directory.js 앞에 로드된다 (명부 모듈의 덮어쓰기 순서 유지).
// ═══════════════════════════════════════════════════════════════════════

Object.assign(AppState, {
    addExpense(description, amount, category, corpChecked, personalChecked, corporateAmountInput) {
        let cardType, corpAmount, personalAmount, receiptImage, corporateReceiptImage, personalReceiptImage;
        const editingItemId = this.editingItemId;
        const previousItem = editingItemId !== null
            ? this.expenseItems.find(item => item.id === editingItemId)
            : null;

        if (corpChecked) {
            corpAmount = Math.min(Math.max(corporateAmountInput || 0, 0), amount);
            const personalAmt = amount - corpAmount;
            if (personalAmt > 0) {
                cardType = 'split';
                personalAmount = personalAmt;
                receiptImage = null;
                corporateReceiptImage = this.tempCorpReceiptImage;
                personalReceiptImage = personalChecked ? this.tempPersonalReceiptImage : null;
            } else {
                cardType = 'corporate';
                personalAmount = null;
                receiptImage = this.tempCorpReceiptImage;
                corporateReceiptImage = null;
                personalReceiptImage = null;
            }
        } else if (personalChecked) {
            cardType = 'personal';
            corpAmount = null;
            personalAmount = amount;
            receiptImage = this.tempPersonalReceiptImage;
            corporateReceiptImage = null;
            personalReceiptImage = null;
        } else {
            cardType = 'corporate';
            corpAmount = null;
            personalAmount = null;
            receiptImage = this.tempCorpReceiptImage;
            corporateReceiptImage = null;
            personalReceiptImage = null;
        }

        if (this.editingItemId !== null) {
            const index = this.expenseItems.findIndex(item => item.id === this.editingItemId);
            if (index !== -1) {
                const item = this.expenseItems[index];
                item.description = description;
                item.amount = amount;
                item.category = category;
                item.cardType = cardType;
                item.corporateAmount = corpAmount;
                item.personalAmount = personalAmount;
                item.receiptImage = receiptImage;
                item.corporateReceiptImage = corporateReceiptImage;
                item.personalReceiptImage = personalReceiptImage;
            }
        } else {
            const item = {
                id: Date.now(),
                description,
                amount,
                category,
                cardType,
                corporateAmount: corpAmount,
                personalAmount: personalAmount,
                receiptImage,
                corporateReceiptImage,
                personalReceiptImage
            };
            this.expenseItems.push(item);
        }
        // 항목이 바뀌면 자부담을 다시 항목 합계 기준으로 재계산 — 수동 오버라이드 해제
        this.selfPayManuallyOverridden = false;
        this.cancelEdit();
        this.render();
        return this.save();
    },

    deleteExpense(id) {
        this.expenseItems = this.expenseItems.filter(item => item.id !== id);
        this.selfPayManuallyOverridden = false;
        if (this.editingItemId === id) {
            this.cancelEdit();
        }
        this.save();
        this.render();
    },

    startEditExpense(id) {
        const item = this.expenseItems.find(item => item.id === id);
        if (item) {
            this.editingItemId = id;
            document.getElementById('expense-desc-input').value = item.description;
            document.getElementById('expense-amount-input').value = formatAmount(item.amount);
            document.getElementById('expense-category-select').value = item.category;

            // Card type / split payment
            const cardType = item.cardType || 'corporate';
            const corpAmount = (item.corporateAmount !== undefined && item.corporateAmount !== null)
                ? item.corporateAmount
                : (cardType === 'personal' ? 0 : item.amount);
            const personalAmount = (item.personalAmount !== undefined && item.personalAmount !== null)
                ? item.personalAmount
                : (cardType === 'corporate' ? 0 : item.amount);

            document.getElementById('expense-corp-check').checked = (cardType === 'corporate' || cardType === 'split' || corpAmount > 0);
            document.getElementById('expense-personal-check').checked = (cardType === 'personal' || cardType === 'split' || personalAmount > 0);
            document.getElementById('expense-corporate-amount-input').value = corpAmount > 0 ? formatAmount(corpAmount) : '';
            document.getElementById('expense-personal-amount-input').value = personalAmount > 0 ? formatAmount(personalAmount) : '';

            // Load receipt preview status
            this.tempCorpReceiptImage = (cardType === 'split') ? (item.corporateReceiptImage || null) : (cardType === 'corporate' ? (item.receiptImage || null) : null);
            this.tempPersonalReceiptImage = (cardType === 'split') ? (item.personalReceiptImage || null) : (cardType === 'personal' ? (item.receiptImage || null) : null);

            // ⚠️ 기존 저장된 카드 금액(수동 분할값 등)을 보존해야 하므로 autoSetTogglesAndCorp()는 호출하지 않는다.
            // 대신 수동 입력된 1인당 자부담 상태를 프리뷰에 정확히 동기화
            const memberCount = this.memberCount || (this.attendees ? this.attendees.length : 0);
            if (memberCount > 0) {
                const otherItems = (this.expenseItems || []).filter(it => it.id !== id);
                const otherSelfPay = otherItems.reduce((s, it) => s + (it.personalAmount || 0), 0);
                const totalProjSelfPay = otherSelfPay + personalAmount;
                const perPersonVal = Math.round(totalProjSelfPay / memberCount);

                const policyResult = SettlementCalculator.calculate(
                    memberCount,
                    [...otherItems, { amount: item.amount, category: item.category }],
                    0,
                    this.rules || DefaultRules
                );
                const policyPerPerson = Math.round(policyResult.totalSelfPay / memberCount);
                if (Math.abs(perPersonVal - policyPerPerson) >= 1) {
                    _manualPendingPerPerson = perPersonVal;
                } else {
                    _manualPendingPerPerson = null;
                }
            } else {
                _manualPendingPerPerson = null;
            }

            updateCardTypeUI();
            updatePendingSelfPayPreview();

            const corpStatusEl = document.getElementById('receipt-corp-status');
            const corpThumbEl = document.getElementById('receipt-corp-thumb');
            const deleteCorpBtn = document.getElementById('delete-receipt-corp-btn');
            if (this.tempCorpReceiptImage) {
                if (corpThumbEl) {
                    corpThumbEl.src = this.tempCorpReceiptImage;
                    corpThumbEl.classList.remove('hidden');
                }
                if (corpStatusEl) corpStatusEl.classList.add('hidden');
                if (deleteCorpBtn) deleteCorpBtn.classList.remove('hidden');
            } else {
                if (corpThumbEl) {
                    corpThumbEl.src = '';
                    corpThumbEl.classList.add('hidden');
                }
                if (corpStatusEl) corpStatusEl.classList.add('hidden');
                if (deleteCorpBtn) deleteCorpBtn.classList.add('hidden');
            }
            document.getElementById('expense-receipt-corp-input').value = '';

            const personalStatusEl = document.getElementById('receipt-personal-status');
            const personalThumbEl = document.getElementById('receipt-personal-thumb');
            const deletePersonalBtn = document.getElementById('delete-receipt-personal-btn');
            if (this.tempPersonalReceiptImage) {
                if (personalThumbEl) {
                    personalThumbEl.src = this.tempPersonalReceiptImage;
                    personalThumbEl.classList.remove('hidden');
                }
                if (personalStatusEl) personalStatusEl.classList.add('hidden');
                if (deletePersonalBtn) deletePersonalBtn.classList.remove('hidden');
            } else {
                if (personalThumbEl) {
                    personalThumbEl.src = '';
                    personalThumbEl.classList.add('hidden');
                }
                if (personalStatusEl) personalStatusEl.classList.add('hidden');
                if (deletePersonalBtn) deletePersonalBtn.classList.add('hidden');
            }
            document.getElementById('expense-receipt-personal-input').value = '';

            const submitBtn = document.getElementById('add-expense-btn');
            submitBtn.innerHTML = `<span class="btn-icon">💾</span> 수정 완료`;
            document.getElementById('cancel-edit-btn').classList.remove('hidden');

            document.getElementById('add-expense-card').scrollIntoView({ behavior: 'smooth' });
            document.getElementById('expense-desc-input').focus();
        }
    },

    cancelEdit() {
        this.editingItemId = null;
        _manualPendingPerPerson = null;
        document.getElementById('expense-desc-input').value = '';
        document.getElementById('expense-amount-input').value = '';
        document.getElementById('expense-category-select').selectedIndex = 0;

        document.getElementById('expense-corp-check').checked = true;
        document.getElementById('expense-personal-check').checked = false;
        document.getElementById('expense-corporate-amount-input').value = '';
        document.getElementById('expense-personal-amount-input').value = '';

        document.getElementById('expense-receipt-corp-input').value = '';
        this.tempCorpReceiptImage = null;
        document.getElementById('receipt-corp-status').classList.add('hidden');
        const corpThumbEl = document.getElementById('receipt-corp-thumb');
        if (corpThumbEl) { corpThumbEl.src = ''; corpThumbEl.classList.add('hidden'); }
        const deleteCorpBtn = document.getElementById('delete-receipt-corp-btn');
        if (deleteCorpBtn) deleteCorpBtn.classList.add('hidden');

        document.getElementById('expense-receipt-personal-input').value = '';
        this.tempPersonalReceiptImage = null;
        document.getElementById('receipt-personal-status').classList.add('hidden');
        const personalThumbEl = document.getElementById('receipt-personal-thumb');
        if (personalThumbEl) { personalThumbEl.src = ''; personalThumbEl.classList.add('hidden'); }
        const deletePersonalBtn = document.getElementById('delete-receipt-personal-btn');
        if (deletePersonalBtn) deletePersonalBtn.classList.add('hidden');

        updateCardTypeUI();
        updatePendingSelfPayPreview();

        const submitBtn = document.getElementById('add-expense-btn');
        submitBtn.innerHTML = `<span class="btn-icon">✨</span> 항목 추가`;
        document.getElementById('cancel-edit-btn').classList.add('hidden');
    },

    findDirectoryNamesByEmployeeId(employeeId) {
        const targetId = String(employeeId || '').trim();
        if (!targetId || !this.directory || typeof this.directory !== 'object') return [];
        const matchedNames = [];
        Object.entries(this.directory).forEach(([dirName, entry]) => {
            if (!entry) return;
            const ids = (typeof entry === 'object' && Array.isArray(entry.ids) && entry.ids.length > 0)
                ? entry.ids.map(v => String(v || '').trim())
                : [String(typeof entry === 'object' ? (entry.id || '') : entry).trim()];
            if (ids.includes(targetId)) {
                matchedNames.push(dirName);
            }
        });
        return matchedNames;
    },

    addAttendee(name, employeeId) {
        const editingAttendeeId = this.editingAttendeeId;
        const previousAttendee = editingAttendeeId !== null
            ? this.attendees.find(attendee => attendee.id === editingAttendeeId)
            : null;
        const normalizedName = String(name || '').trim();
        const normalizedEmployeeId = String(employeeId || '').trim();
        const registeredOwners = this.findDirectoryNamesByEmployeeId(normalizedEmployeeId);
        // 전사원 명부에 없는 사번은 참석자로 추가할 수 없음 (v1.7.134)
        if (registeredOwners.length === 0) {
            const msg = `사번 ${normalizedEmployeeId}은(는) 전사원 명부에 없습니다. 명부에 등록된 사번만 참석자로 추가할 수 있습니다.`;
            if (typeof window.showAttendeeError === 'function') {
                window.showAttendeeError(msg);
            } else if (typeof showAlertModal === 'function') {
                showAlertModal(msg, '명부에 없는 사번', '⚠️');
            }
            return false;
        }
        if (!registeredOwners.includes(normalizedName)) {
            const msg = `사번 ${normalizedEmployeeId}은(는) '${registeredOwners.join(', ')}'의 사번입니다. 이름과 사번이 일치하지 않아 추가할 수 없습니다.`;
            if (typeof window.showAttendeeError === 'function') {
                window.showAttendeeError(msg);
            } else if (typeof showAlertModal === 'function') {
                showAlertModal(msg, '이름·사번 불일치', '⚠️');
            }
            return false;
        }
        const duplicateAttendee = normalizedEmployeeId
            ? this.attendees.find(attendee =>
                attendee && String(attendee.employeeId || '').trim() === normalizedEmployeeId &&
                String(attendee.id) !== String(this.editingAttendeeId)
            )
            : null;
        if (duplicateAttendee) {
            this.showAttendeeDuplicateHint(duplicateAttendee, normalizedEmployeeId);
            return false;
        }

        this.clearAttendeeDuplicateHint();

        if (this.editingAttendeeId !== null) {
            const index = this.attendees.findIndex(att => att.id === this.editingAttendeeId);
            if (index !== -1) {
                const oldName = this.attendees[index].name;
                // If name changed, remove old directory key (preserve count on new key)
                if (oldName !== name && this.directory[oldName] !== undefined) {
                    const oldData = this.directory[oldName];
                    const oldCount = typeof oldData === 'object' ? (oldData.count || 0) : 0;
                    delete this.directory[oldName];
                    if (!this.directory[name]) {
                        this.directory[name] = { id: employeeId, count: oldCount };
                    }
                } else if (this.directory[name]) {
                    const cur = this.directory[name];
                    this.directory[name] = { id: employeeId, count: typeof cur === 'object' ? (cur.count || 0) : 0 };
                }
                this.attendees[index].name = name;
                this.attendees[index].employeeId = employeeId;
            }
        } else {
            const attendee = { id: Date.now(), name, employeeId };
            this.attendees.push(attendee);
        }

        // Ensure person exists in directory (without touching count)
        if (!this.directory[name]) {
            this.directory[name] = { id: employeeId, count: 0 };
        } else if (typeof this.directory[name] !== 'object') {
            this.directory[name] = { id: this.directory[name], count: 0 };
        }
        
        this.memberCount = this.attendees.length;

        this.cancelEditAttendee();
        this.save();
        this.render();
        this.updateDatalist();
        return true;
    },

    // 브라우저 기본 alert 대신 이름 입력란 옆에서 중복 사번을 안내한다.
    showAttendeeDuplicateHint(attendee, employeeId) {
        const hint = document.getElementById('attendee-duplicate-hint');
        const nameInput = document.getElementById('attendee-name-input');
        const idInput = document.getElementById('attendee-id-input');
        if (hint) {
            hint.textContent = `⚠ 이미 등록됨: ${attendee.name} (사번 ${employeeId})`;
            hint.classList.remove('hidden');
        }
        if (nameInput) nameInput.setAttribute('aria-invalid', 'true');
        if (idInput) idInput.setAttribute('aria-invalid', 'true');
    },

    clearAttendeeDuplicateHint() {
        const hint = document.getElementById('attendee-duplicate-hint');
        const nameInput = document.getElementById('attendee-name-input');
        const idInput = document.getElementById('attendee-id-input');
        if (hint) {
            hint.textContent = '';
            hint.classList.add('hidden');
        }
        if (nameInput) nameInput.removeAttribute('aria-invalid');
        if (idInput) idInput.removeAttribute('aria-invalid');
    },

    deleteAttendee(id) {
        this.attendees = this.attendees.filter(att => att.id !== id);
        if (this.editingAttendeeId === id) {
            this.cancelEditAttendee();
        }
        this.memberCount = this.attendees.length;
        this.save();
        this.render();
    },

    clearAttendees() {
        this.attendees = [];
        this.cancelEditAttendee();
        this.memberCount = 0;
        this.save();
        this.render();
    },

    startEditAttendee(id) {
        const attendee = this.attendees.find(att => att.id === id);
        if (attendee) {
            this.editingAttendeeId = id;
            document.getElementById('attendee-name-input').value = attendee.name;
            document.getElementById('attendee-id-input').value = attendee.employeeId;

            const submitBtn = document.getElementById('add-attendee-btn');
            submitBtn.innerHTML = `<span class="btn-icon">💾</span> 수정 완료`;
            document.getElementById('cancel-edit-attendee-btn').classList.remove('hidden');

            document.getElementById('add-attendee-card').scrollIntoView({ behavior: 'smooth' });
            document.getElementById('attendee-name-input').focus();
        }
    },

    cancelEditAttendee() {
        this.editingAttendeeId = null;
        this.clearAttendeeDuplicateHint();
        document.getElementById('attendee-name-input').value = '';
        document.getElementById('attendee-id-input').value = '';

        const submitBtn = document.getElementById('add-attendee-btn');
        submitBtn.innerHTML = `<span class="btn-icon">👥</span> 참석 추가`;
        document.getElementById('cancel-edit-attendee-btn').classList.add('hidden');
    },

    updateDatalist() {
        // 커스텀 드롭다운 방식으로 전환 — datalist는 더 이상 사용 안 함
    },

    // deleteFromDirectory는 js/directory.js 모듈이 담당한다 (사원 키 단위 부분 저장). 예전 버전은 공유 명부 전체를
    // 덮어쓰는 방식이라 v1.7.110에서 제거.

    getMaxDirectoryAttendanceCount() {
        if (!this.directory) return 0;
        let maxCount = 0;
        Object.keys(this.directory).forEach(name => {
            const entry = this.directory[name];
            if (typeof entry === 'object' && entry.counts) {
                Object.values(entry.counts).forEach(c => {
                    const cnt = Number(c) || 0;
                    if (cnt > maxCount) maxCount = cnt;
                });
            } else if (typeof entry === 'object' && entry.count) {
                const cnt = Number(entry.count) || 0;
                if (cnt > maxCount) maxCount = cnt;
            }
        });
        return maxCount;
    },

    // addDirectoryEntry는 js/directory.js 모듈이 담당한다 (사원 키 단위 부분 저장). 예전 버전은 공유 명부 전체를
    // 덮어쓰는 방식이라 v1.7.110에서 제거.

    startEditDirectory(name, id) {
        if (!this.hasAdminAccess) {
            alert(t('alert.edit_restricted_admin_only'));
            return;
        }
        const data = this.directory[name];
        if (data !== undefined) {
            this.editingDirName = name;
            this.editingDirId = id ? String(id) : String(typeof data === 'object' ? data.id : data);
            const idVal = this.editingDirId;
            document.getElementById('dir-name-input').value = name;
            document.getElementById('dir-id-input').value = idVal;

            const submitBtn = document.getElementById('add-dir-btn');
            submitBtn.innerHTML = `<span class="btn-icon">💾</span> 수정 완료`;
            document.getElementById('cancel-edit-dir-btn').classList.remove('hidden');

            document.getElementById('add-dir-card').scrollIntoView({ behavior: 'smooth' });
            document.getElementById('dir-name-input').focus();
        }
    },

    cancelEditDirectory() {
        this.editingDirName = null;
        document.getElementById('dir-name-input').value = '';
        document.getElementById('dir-id-input').value = '';

        const submitBtn = document.getElementById('add-dir-btn');
        submitBtn.innerHTML = `<span class="btn-icon">🗂️</span> 사원 등록`;
        document.getElementById('cancel-edit-dir-btn').classList.add('hidden');
    },

    filterDirectoryList(rawTerm) {
        const term = (rawTerm !== undefined ? rawTerm : (this.dirSearchQuery || '')).trim().toLowerCase();
        this.dirSearchQuery = term;

        const searchInput = document.getElementById('dir-search-input');
        if (searchInput && rawTerm !== undefined && searchInput.value !== rawTerm) {
            searchInput.value = rawTerm;
        }
        const clearBtn = document.getElementById('dir-search-clear-btn');
        if (clearBtn) {
            clearBtn.classList.toggle('hidden', !term);
        }

        const container = document.getElementById('directory-container');
        const countEl = document.getElementById('directory-count');
        if (!container) return;

        const rows = container.querySelectorAll('.expense-row');
        const totalCount = rows.length;

        let matchCount = 0;
        rows.forEach(row => {
            const name = (row.dataset.dirName || '').toLowerCase();
            const id = (row.dataset.dirId || '').toLowerCase();
            const isMatch = !term || name.includes(term) || id.includes(term);
            row.style.display = isMatch ? 'flex' : 'none';
            if (isMatch) matchCount++;
        });

        // 기존 검색 결과 없음 요소 제거
        const existingNoResult = container.querySelector('#dir-search-no-result');
        if (existingNoResult) existingNoResult.remove();

        if (totalCount > 0 && matchCount === 0 && term) {
            const noResultEl = document.createElement('div');
            noResultEl.id = 'dir-search-no-result';
            noResultEl.className = 'empty-state';
            noResultEl.style.padding = '1.5rem 0';
            noResultEl.innerHTML = `<p style="font-size: 0.82rem; color: var(--text-secondary); margin: 0;">'<strong style="color:var(--text-primary);">${this.escapeHtml(term)}</strong>' 와(과) 일치하는 사원이 없습니다.</p>`;
            container.appendChild(noResultEl);
        }

        if (countEl) {
            if (!term) {
                countEl.textContent = totalCount;
            } else {
                countEl.innerHTML = `<span style="color:var(--color-secondary); font-weight:700;">${matchCount}</span><span style="font-size:0.85em; opacity:0.8;">/${totalCount}</span>`;
            }
        }
    },

    // updateRules / resetRules 는 js/rules-manager.js 로 분리됨 (v1.7.70)

    clearClubData(previousClub = null) {
        const deletedExpenseCount = this.expenseItems.length;
        const deletedAttendeeCount = this.attendees.length;
        const deletedPhotoCount = this.eventPhotos.length;
        this.expenseItems = [];
        this.attendees = [];
        this.memberCount = 0;
        this.nonMemberCount = 0;
        this.eventNote = '';
        // 상품비 연간 누적은 세션 데이터가 아니라 클럽 단위 확정값 — 0으로 지우면 연 50만원 한도
        // 검증이 "누적 0원" 기준으로 계산돼 한도 초과 등록이 통과되는 구멍이 생김 (v1.6.233)
        this.previousPrizeTotal = (this.clubId && this.clubRegistry[this.clubId])
            ? (this.clubRegistry[this.clubId].prizeUsed || 0)
            : 0;
        this.eventPhotos = [];
        this.tempCorpReceiptImage = null;
        this.tempPersonalReceiptImage = null;
        this.lastCalculatedSelfPay = 0;
        this.selfPayManuallyOverridden = false;
        this.editingItemId = null;
        this.editingAttendeeId = null;
        if (this.editingHistoryId) {
            if (typeof this.cancelEditMode === 'function') this.cancelEditMode();
            else this.editingHistoryId = null;
        }
        this.save();
        this.render();

        const memberInput = document.getElementById('member-count-input');
        const prizeInput = document.getElementById('prev-prize-input');
        if (memberInput) memberInput.value = 0;
        if (prizeInput) prizeInput.value = formatAmount(this.previousPrizeTotal);

        this.cancelEdit();
        this.cancelEditAttendee();
    },
});
