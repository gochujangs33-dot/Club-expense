// ============================================================
// js/init-expense-form.js — 비용 항목 입력 폼 (DOMContentLoaded 중 F 구역)
// ============================================================
// v1.7.128: app.js 에서 분리. 실행 순서·코드 본문은 원래와 동일.
//   - 비용 항목 추가/수정 폼, 법인·개인카드 분담, 영수증 첨부, 총액·카테고리 변경 자동 계산
//   - 바깥 함수(syncPrizeTotalFromItems)는 인자로 받는다 (선언은 app.js 에 그대로 둠)

window.__initExpenseForm = function (ctx) {
    const { syncPrizeTotalFromItems } = ctx;
    // Form submission listener
    const form = document.getElementById('expense-form');
    const descInput = document.getElementById('expense-desc-input');
    const amountInput = document.getElementById('expense-amount-input');
    const catSelect = document.getElementById('expense-category-select');

    form.addEventListener('submit', async (e) => {
        e.preventDefault();

        if (!AppState.hasSelectedClub()) {
            alert('먼저 상단에서 정산할 클럽을 선택해 주세요.');
            const clubSel = document.getElementById('club-name-select');
            if (clubSel) {
                clubSel.scrollIntoView({ behavior: 'smooth', block: 'center' });
                clubSel.focus();
            }
            return;
        }

        // 지난 연도 조회 중에는 비용 항목을 추가·수정할 수 없음 (v1.7.160)
        if (window.__blockIfPastYearSettlement?.()) return;

        const description = descInput.value.trim();
        const amount = parseAmount(amountInput.value);
        const category = catSelect.value;
        const corpChecked = document.getElementById('expense-corp-check').checked;
        const personalChecked = document.getElementById('expense-personal-check').checked;
        const corporateAmount = parseAmount(document.getElementById('expense-corporate-amount-input').value);

        if (description && !isNaN(amount) && amount > 0) {
            // ── 예산 한도 확인: 클럽별 + 전체 총 예산 (EVENT / FACILITY / PRIZE 공통) ──
            // v1.6.217+: 항목별 법인/개인카드 실제 배분이 자부담 기준이 되므로(v1.6.215),
            // "이 항목 전체 금액이 지원되면"이라는 정책 추정치(_newSupport)가 아니라
            // "지금 실제로 법인카드에 배정하려는 금액(_requestedCorp)"만 예산과 비교한다.
            // 법인카드 0원(전액 개인카드=자부담)으로 두면 예산이 소진돼 있어도 항목 추가는 항상 허용된다.
            const _editingId  = AppState.editingItemId || null;
            const _existItems = (AppState.expenseItems || []).filter(i => i.id !== _editingId);
            const _requestedCorp = corpChecked ? Math.min(corporateAmount || 0, amount) : 0;

            // ⓪ 행사비: 인당 법인카드 지원액이 "인원수 대비 정책 계산값"을 초과하면 확인
            // (예산이 충분해도 대상 — 클럽 예산 초과 여부는 별개인 ①/② 에서 확인)
            // ⓐ 정책 계산값 초과~85,000원 이내 = 이 자리에서 이사진 승인 여부 팝업(사용자가 답변)
            // ⓑ 85,000원 자체 초과 = 극히 예외적인 케이스라 사용자가 팝업으로 결정하지 않고,
            //    관리자가 "클럽 관리" 탭에서 그 클럽에 한해 미리 승인해둔 경우에만 자동 허용(v1.6.220)
            if (category === ExpenseCategory.EVENT && !_corpOverLimitApproved) {
                const _memberCount = AppState.memberCount || 0;
                const _rules = AppState.rules || DefaultRules;
                const _perPersonCap = _rules.deduction4 || 85000;
                if (_memberCount > 0 && _requestedCorp > 0) {
                    const _existingEventItems = _existItems.filter(i => i.category === ExpenseCategory.EVENT);
                    const _existingCorpSum = _existingEventItems.reduce((s, i) => s + (i.corporateAmount || 0), 0);
                    const _requestedPerPersonCorp = (_existingCorpSum + _requestedCorp) / _memberCount;

                    // 정책(구간표) 계산상 인원수 대비 지원 가능한 금액 — 실제 행사비 기준
                    const _eventItemsForCheck = [..._existingEventItems, { category: ExpenseCategory.EVENT, amount }];
                    const _eventResult = SettlementCalculator.calculate(_memberCount, _eventItemsForCheck, 0, _rules);
                    const _bracketPerPersonSupport = _eventResult.finalSupportAmount / _memberCount;

                    const _revertToBracket = () => {
                        const _reverted = Math.max(0, Math.min(amount, Math.round(_bracketPerPersonSupport * _memberCount) - _existingCorpSum));
                        const _corpInput = document.getElementById('expense-corporate-amount-input');
                        if (_corpInput) _corpInput.value = formatAmount(_reverted);
                        if (typeof updateCardTypeUI === 'function') updateCardTypeUI();
                    };

                    if (_requestedPerPersonCorp > _perPersonCap) {
                        // ⓑ 인당 85,000원 정책 최대치 자체를 초과 — 극히 예외적인 경우라 사용자가 그 자리에서
                        // 팝업으로 직접 승인하지 않고, 관리자가 클럽 관리에서 미리 승인해둔 클럽만 허용한다.
                        const _clubEntry = (AppState.clubId && AppState.clubRegistry[AppState.clubId])
                            ? AppState.clubRegistry[AppState.clubId]
                            : (AppState.clubName ? Object.values(AppState.clubRegistry || {}).find(c => c.name === AppState.clubName) : null);
                        const _hasOverLimitApproval = Boolean((_clubEntry && _clubEntry.allowOverLimitSupport) || (AppState.editingHistoryId && AppState._editingOverLimitApproved));
                        if (_hasOverLimitApproval) {
                            // 관리자 승인된 클럽(또는 기존 승인 이력 수정 중) → 클럽 잔여 예산 내에서 사용 가능한 최대 금액으로 재계산 후 진행
                            const _cb = AppState.getClubBudget ? AppState.getClubBudget() : 0;
                            const _cu = AppState.getClubUsedBudget ? AppState.getClubUsedBudget() : 0;
                            const _already = _existItems.reduce((s, i) => s + (i.corporateAmount || 0), 0);
                            const _realRemaining = _cb > 0 ? Math.max(0, _cb - _cu - _already) : Infinity;
                            const _maxUsable = Math.min(amount, _realRemaining === Infinity ? amount : _realRemaining);
                            const _corpInput = document.getElementById('expense-corporate-amount-input');
                            if (_corpInput) _corpInput.value = formatAmount(_maxUsable);
                            if (typeof updateCardTypeUI === 'function') updateCardTypeUI();
                            // 계속 진행 (재확인 없이 아래 예산 검증으로 이어짐)
                        } else {
                            showPrizeModal(
                                `인당 정책 최대 지원금(${_perPersonCap.toLocaleString()}원)을 초과하는 금액입니다.\n` +
                                `이 클럽은 관리자로부터 "85,000원 초과 지원" 승인을 받지 않았습니다.\n` +
                                `필요하면 관리자에게 클럽 관리 탭에서 승인해 달라고 요청해 주세요.`,
                                () => _revertToBracket(),
                                'block'
                            );
                            return;
                        }
                    } else if (_requestedPerPersonCorp > _bracketPerPersonSupport) {
                        // ⓐ 주의: 정책 계산값은 넘지만 85,000원 이내
                        showCorpOverLimitModal(
                            `참석 인원 대비 정책상 지원 가능한 금액(<b>${Math.round(_bracketPerPersonSupport).toLocaleString()}원/인</b>)을 초과합니다.<br>` +
                            `이사진 승인 하에 인당 최대 <b>${_perPersonCap.toLocaleString()}원</b>까지 지원받기로 하였나요?`,
                            () => { _corpOverLimitApproved = true; },
                            () => { _corpOverLimitApproved = false; _revertToBracket(); }
                        );
                        return;
                    }
                }
            }

            // ⓪-2 시설·장비: 법인카드 지정액이 인당 한도(facilityLimit × 인원수)를 초과하면 차단 (v1.6.233)
            // 단, 관리자가 [클럽 관리 > 시설 전액] 1회 승인을 활성화한 클럽은 잔여 예산 전액까지 허용 (v1.7.44)
            const _facilityClubEntry = (AppState.clubId && AppState.clubRegistry[AppState.clubId])
                ? AppState.clubRegistry[AppState.clubId]
                : (AppState.clubName ? Object.values(AppState.clubRegistry || {}).find(c => c.name === AppState.clubName) : null);
            const _facilityFullApproved = Boolean((_facilityClubEntry && _facilityClubEntry.allowFacilityFullBudget) || (AppState.editingHistoryId && AppState._editingFacilityFullApproved));
            if (category === ExpenseCategory.FACILITY && _requestedCorp > 0 && !_facilityFullApproved) {
                const _fMemberCount = AppState.memberCount || 0;
                if (_fMemberCount > 0) {
                    const _fLimit = (AppState.rules || DefaultRules).facilityLimit || 85000;
                    const _fCapTotal = _fMemberCount * _fLimit;
                    const _fExistingCorp = _existItems
                        .filter(i => i.category === ExpenseCategory.FACILITY)
                        .reduce((s, i) => s + (i.corporateAmount || 0), 0);
                    if (_fExistingCorp + _requestedCorp > _fCapTotal) {
                        const _fCapLeft = Math.max(0, _fCapTotal - _fExistingCorp);
                        showPrizeModal(
                            `시설·장비 이용료의 법인카드 사용은 인당 ${_fLimit.toLocaleString()}원을 초과할 수 없습니다.\n` +
                            `(인당 ${_fLimit.toLocaleString()}원 × ${_fMemberCount}명 = 최대 ${_fCapTotal.toLocaleString()}원)\n` +
                            `이 항목에 사용 가능한 법인카드: ${_fCapLeft.toLocaleString()}원\n` +
                            `확인을 누르면 법인카드 금액이 한도로 조정되고, 초과분은 개인카드(자부담)로 처리됩니다.`,
                            () => {
                                const _corpInput = document.getElementById('expense-corporate-amount-input');
                                if (_corpInput) _corpInput.value = formatAmount(Math.min(amount, _fCapLeft));
                                if (typeof updateCardTypeUI === 'function') updateCardTypeUI();
                            },
                            'block'
                        );
                        return;
                    }
                }
            }

            // ① 클럽 배정 예산 초과 확인 (getClubUsedBudget()이 수정 모드일 때 이 이력 자신의 몫을 이미 제외함)
            const _clubBudget = AppState.getClubBudget ? AppState.getClubBudget() : 0;
            if (_clubBudget > 0 && _requestedCorp > 0) {
                const _clubUsed = AppState.getClubUsedBudget ? AppState.getClubUsedBudget() : 0;
                // 이번 세션에서 다른 항목에 이미 실제로 배정된 법인카드 금액도 함께 차감
                const _alreadyCorpAssigned = _existItems.reduce((s, i) => s + (i.corporateAmount || 0), 0);
                const _budgetLeft = Math.max(0, _clubBudget - _clubUsed - _alreadyCorpAssigned);

                if (_requestedCorp > _budgetLeft) {
                    showPrizeModal(
                        `법인카드로 지정한 금액이 클럽 잔여 예산을 초과합니다.\n` +
                        `실제 남은 예산: ${_budgetLeft.toLocaleString()}원\n` +
                        `법인카드 지정액: ${_requestedCorp.toLocaleString()}원\n` +
                        `법인카드 금액을 줄이세요 (초과분은 개인카드=자부담으로 처리하면 항목 추가가 가능합니다).`,
                        null, 'block'
                    );
                    return;
                }
            }

            // ② 전체 총 예산 초과 확인
            // v1.7.161: 기준은 항상 정산 날짜 연도(지난 연도는 조회 전용이라 사실상 올해)의 총 예산·클럽 목록,
            // 그리고 ①과 같이 "이번 정산의 다른 항목에 이미 배정한 법인카드"도 먼저 뺀다
            // (빼지 않으면 항목을 나눠 넣을 때마다 각각 통과해 합계가 총 예산을 넘을 수 있었음)
            const _totalYear = ClubYearLedger.settlementYear();
            const _totalBudget = AppState.getClubTotalBudgetForYear
                ? AppState.getClubTotalBudgetForYear(_totalYear)
                : (AppState.clubTotalBudget || 0);
            if (_totalBudget > 0 && _requestedCorp > 0) {
                const _yearRegistry = (AppState.getActiveQueryYear && _totalYear === AppState.getActiveQueryYear())
                    ? (AppState.clubRegistry || {})
                    : (AppState.getClubRegistryForYear ? AppState.getClubRegistryForYear(_totalYear) : (AppState.clubRegistry || {}));
                let _allUsed = Object.values(_yearRegistry)
                    .reduce((sum, c) => sum + ((c && c.usedBudget) || 0), 0);
                // 이력 수정 모드: 이 이력이 원래 기여했던 지원금은 전체 사용액에서도 동일하게 제외
                if (AppState.editingHistoryId) {
                    _allUsed = Math.max(0, _allUsed - (AppState._editingOriginalSupport || 0));
                }
                const _allPriorUsed = Object.values(_yearRegistry)
                    .reduce((sum, c) => sum + ((c && c.priorUsed) || 0), 0);
                const _totalUsed = _allPriorUsed + _allUsed;
                // 이번 정산의 다른 항목에 이미 배정한 법인카드 금액 (수정 중인 항목 자신은 제외됨 — _existItems)
                const _sessionCorpForTotal = _existItems.reduce((s, i) => s + (i.corporateAmount || 0), 0);
                const _totalLeft = Math.max(0, _totalBudget - _totalUsed - _sessionCorpForTotal);

                if (_requestedCorp > _totalLeft) {
                    showPrizeModal(
                        `법인카드로 지정한 금액이 전체 클럽 총 잔여 예산을 초과합니다.\n` +
                        `총 잔여 예산: ${_totalLeft.toLocaleString()}원` +
                        (_sessionCorpForTotal > 0 ? ` (이번 정산의 다른 항목 법인카드 ${_sessionCorpForTotal.toLocaleString()}원 차감 후)` : '') + `\n` +
                        `법인카드 지정액: ${_requestedCorp.toLocaleString()}원\n` +
                        `법인카드 금액을 줄이세요 (초과분은 개인카드=자부담으로 처리하면 항목 추가가 가능합니다).`,
                        null, 'block'
                    );
                    return;
                }
            }
            // ────────────────────────────────────────────────────────────────

            // 상품비 검증 (개인카드 사용 불가, 50만원 한도, 클럽 예산 내)
            if (category === ExpenseCategory.PRIZE) {
                const editingId = AppState.editingItemId || null;
                const existingPrize = (AppState.expenseItems || [])
                    .filter(i => i.category === ExpenseCategory.PRIZE && i.id !== editingId)
                    .reduce((s, i) => s + (i.amount || 0), 0);
                const prizeLimit = AppState.rules.prizeLimit || 500000;
                const prizeRemaining = prizeLimit - existingPrize - (AppState.previousPrizeTotal || 0);

                if (prizeRemaining <= 0) {
                    showPrizeModal('상품비 연 한도 50만원을 모두 사용했습니다.\n더 이상 추가할 수 없습니다.', null, 'block');
                    return;
                }
                if (amount > prizeRemaining) {
                    showPrizeModal(`상품비 연 한도 50만원을 초과할 수 없습니다.\n최대 ${prizeRemaining.toLocaleString()}원까지 입력 가능합니다.`, () => {
                        amountInput.value = formatAmount(prizeRemaining);
                        autoSetTogglesAndCorp(); updateCardTypeUI();
                    }, 'warn');
                    return;
                }
                // 클럽 예산 잔여 확인 (상품비도 클럽 예산에서 지출)
                const corpAvail = _calcCorpForItem(amount, category);
                if (corpAvail < amount) {
                    const clubBudget = AppState.getClubBudget ? AppState.getClubBudget() : 0;
                    const clubUsed = AppState.getClubUsedBudget ? AppState.getClubUsedBudget() : 0;
                    const budgetLeft = Math.max(0, clubBudget - clubUsed);
                    showPrizeModal(`클럽 잔여 예산이 부족합니다.\n잔여 예산: ${budgetLeft.toLocaleString()}원\n상품비는 클럽 예산 내에서만 지출 가능합니다.`, null, 'block');
                    return;
                }
            }
            const hadReceipt = !!(AppState.tempCorpReceiptImage || AppState.tempPersonalReceiptImage);
            const syncResult = AppState.addExpense(description, amount, category, corpChecked, personalChecked, corporateAmount);
            if (hadReceipt) {
                const synced = await syncResult;
                if (!synced) {
                    alert('영수증은 항목에 반영됐지만 서버 저장에 실패했습니다. 네트워크를 확인한 뒤 항목을 다시 열어 저장해 주세요.');
                }
            }
            _corpOverLimitApproved = false; // 승인 플래그는 항목 하나당 1회만 유효 — 추가 완료 후 소진
            syncPrizeTotalFromItems();
            descInput.focus();
        }
    });

    // Card type checkbox listeners
    const corpCheck = document.getElementById('expense-corp-check');
    const personalCheck = document.getElementById('expense-personal-check');
    const corporateAmountInput = document.getElementById('expense-corporate-amount-input');
    if (corpCheck) corpCheck.addEventListener('change', () => { resetCorpAmount(); updateCardTypeUI(); });
    if (personalCheck) personalCheck.addEventListener('change', updateCardTypeUI);
    if (corporateAmountInput) {
        // 법인카드 금액을 손으로 다시 바꾸면 이전 이사진 승인은 무효화 — 새 금액 기준으로 재확인
        corporateAmountInput.addEventListener('input', () => { _corpOverLimitApproved = false; updateCardTypeUI(); });
    }
    // 총액·카테고리 변경 → 토글 자동 설정 + 구간별 법인카드 계산 후 UI 갱신
    amountInput.addEventListener('input', () => { _corpOverLimitApproved = false; autoSetTogglesAndCorp(); updateCardTypeUI(); });
    if (catSelect) catSelect.addEventListener('change', () => {
        _corpOverLimitApproved = false;
        // 시설·장비 선택 시 임원진 승인 여부를 상기시키는 안내 팝업(확인 버튼만, 계산 분기 없음) — v1.6.232
        if (catSelect.value === ExpenseCategory.FACILITY) {
            showFacilityApprovalModal();
        }
        if (catSelect.value === ExpenseCategory.PRIZE) {
            const memberCount = AppState.memberCount || 0;
            const editingId = AppState.editingItemId || null;
            const existingPrize = (AppState.expenseItems || [])
                .filter(i => i.category === ExpenseCategory.PRIZE && i.id !== editingId)
                .reduce((s, i) => s + (i.amount || 0), 0);
            const prizeLimit = AppState.rules.prizeLimit || 500000;
            // 수정 모드의 previousPrizeTotal은 대상 이력의 기존 상품비를 이미 제외한 값이다.
            const _priorPrizeForCheck = AppState.previousPrizeTotal || 0;
            const remaining = prizeLimit - existingPrize - _priorPrizeForCheck;

            if (memberCount < 10) {
                showPrizeModal('10명 이상일 경우에만 사용 가능합니다.', () => {
                    catSelect.value = ExpenseCategory.EVENT;
                    autoSetTogglesAndCorp(); updateCardTypeUI();
                }, 'block');
                return;
            }
            if (remaining <= 0) {
                showPrizeModal('상품비 연 한도 50만원을 모두 사용했습니다.\n더 이상 상품비를 추가할 수 없습니다.', () => {
                    catSelect.value = ExpenseCategory.EVENT;
                    autoSetTogglesAndCorp(); updateCardTypeUI();
                }, 'block');
                return;
            }
            const priorSettled = _priorPrizeForCheck;
            const infoMsg = (existingPrize === 0 && priorSettled === 0)
                ? `참석자가 10명 이상일 때만 상품비를 사용할 수 있습니다.\n상품비는 한 해에 최대 ${prizeLimit.toLocaleString()}원까지 사용 가능합니다.`
                : `참석자가 10명 이상일 때만 상품비를 사용할 수 있습니다.\n올해 남은 상품비 한도는 ${remaining.toLocaleString()}원입니다.`;
            showPrizeModal(infoMsg, () => { autoSetTogglesAndCorp(); updateCardTypeUI(); }, 'info');
            return;
        }
        autoSetTogglesAndCorp(); updateCardTypeUI();
    });
    updateCardTypeUI();

    // Cancel edit listener
    document.getElementById('cancel-edit-btn').addEventListener('click', () => {
        AppState.cancelEdit();
    });

    // clear-all-btn removed from UI (v1.6.83)

    // 법인카드/개인카드 영수증 업로드 (첨부 완료 시 긴 안내 문구 대신 작은 썸네일 이미지 표시)
    const setupSplitReceiptInput = (inputId, statusId, thumbId, deleteBtnId, stateKey, labelText) => {
        const input = document.getElementById(inputId);
        const status = document.getElementById(statusId);
        const thumb = document.getElementById(thumbId);
        const deleteBtn = document.getElementById(deleteBtnId);
        if (!input || !status) return;

        if (thumb) {
            thumb.addEventListener('click', () => {
                if (!AppState[stateKey]) return;
                const modal = document.getElementById('receipt-modal');
                const modalImg = document.getElementById('modal-img');
                const captionText = document.getElementById('modal-caption');
                if (modal && modalImg && captionText) {
                    modalImg.src = AppState[stateKey];
                    captionText.textContent = `${labelText} 영수증 미리보기`;
                    modal.classList.remove('hidden');
                }
            });
        }

        input.addEventListener('change', (e) => {
            const file = e.target.files[0];
            if (file) {
                status.textContent = "⌛ 압축 중...";
                status.classList.remove('hidden');
                if (thumb) thumb.classList.add('hidden');
                compressReceiptImage(file, (compressedBase64) => {
                    if (!AppState.isDraftMediaWithinLimit({ [stateKey]: compressedBase64 })) {
                        status.textContent = `⚠ 첨부 용량 초과`;
                        if (thumb && AppState[stateKey]) {
                            thumb.src = AppState[stateKey];
                            thumb.classList.remove('hidden');
                        }
                        if (deleteBtn) deleteBtn.classList.toggle('hidden', !AppState[stateKey]);
                        return;
                    }
                    AppState[stateKey] = compressedBase64;
                    status.classList.add('hidden');
                    if (thumb) {
                        thumb.src = compressedBase64;
                        thumb.classList.remove('hidden');
                    }
                    if (deleteBtn) deleteBtn.classList.remove('hidden');
                }, MediaStoragePolicy.receipt, err => {
                    status.textContent = `⚠ ${err.message || '압축 실패'}`;
                });
            } else {
                AppState[stateKey] = null;
                status.classList.add('hidden');
                if (thumb) { thumb.src = ''; thumb.classList.add('hidden'); }
                if (deleteBtn) deleteBtn.classList.add('hidden');
            }
        });

        if (deleteBtn) {
            deleteBtn.addEventListener('click', () => {
                AppState[stateKey] = null;
                status.classList.add('hidden');
                if (thumb) { thumb.src = ''; thumb.classList.add('hidden'); }
                input.value = '';
                deleteBtn.classList.add('hidden');
            });
        }
    };

    setupSplitReceiptInput('expense-receipt-corp-input', 'receipt-corp-status', 'receipt-corp-thumb', 'delete-receipt-corp-btn', 'tempCorpReceiptImage', '법인카드');
    setupSplitReceiptInput('expense-receipt-personal-input', 'receipt-personal-status', 'receipt-personal-thumb', 'delete-receipt-personal-btn', 'tempPersonalReceiptImage', '개인카드');

    // Lightbox modal close handler
    const receiptModal = document.getElementById('receipt-modal');
    if (receiptModal) {
        const closeBtn = receiptModal.querySelector('.modal-close');
        if (closeBtn) {
            closeBtn.addEventListener('click', () => {
                receiptModal.classList.add('hidden');
            });
        }
        receiptModal.addEventListener('click', (e) => {
            if (e.target === receiptModal) {
                receiptModal.classList.add('hidden');
            }
        });
    }
};
