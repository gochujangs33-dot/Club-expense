// ═══════════════════════════════════════════════════════════════════════
// js/state-render.js — AppState: 정산 화면 전체 렌더링(render) · 클럽 예산 진행바 · HTML 이스케이프 (v1.7.115 app.js에서 분리)
//  app.js 의 AppState 객체에 Object.assign 으로 메서드를 붙인다. 메서드 본문은 app.js 시절과 동일하다.
//  index.html 에서 app.js 바로 뒤, js/directory.js 앞에 로드된다 (명부 모듈의 덮어쓰기 순서 유지).
// ═══════════════════════════════════════════════════════════════════════

// 정산 구간(가·나·다·라) 기준 최소 자부담 충족 여부 표시 (표시 전용 — 계산은 SettlementCalculator 결과를 그대로 읽음)
// - 기준: 1인 행사비(시설비 제외)가 속한 구간의 최소 총 자부담(result.totalSelfPay)
// - 실제: 화면에 확정되는 실제 자부담(finalSelfPay)
// - 비율은 행사비 기준(최소/실제 ÷ 행사비). 총비용 기준 비율은 자부담 비율 칸에 따로 표시됨
// 구간 기준 충족 여부 계산 (표시 전용). 행사비가 없거나 참석자가 없으면 null
function getSelfPayStandard(result, finalSelfPay, rules) {
    if (!(result.memberCount > 0) || !(result.eventCost > 0)) return null;
    const r = rules || {};
    const l1 = r.limit1 ?? 30000;
    const l2 = r.limit2 ?? 60000;
    const l3 = r.limit3 ?? 120000;
    const per = result.perPersonEventCost;
    const tier = per <= l1 ? '가' : per <= l2 ? '나' : per <= l3 ? '다' : '라';
    const minTotal = Math.round(result.totalSelfPay || 0);
    const actual = Math.round(finalSelfPay || 0);
    return {
        tier,
        perPersonEventCost: Math.round(per),
        minTotal,
        actual,
        minRatio: (minTotal / result.eventCost * 100).toFixed(1),
        actualRatio: (actual / result.eventCost * 100).toFixed(1),
        ok: actual >= minTotal,
        shortBy: Math.max(0, minTotal - actual)
    };
}

// 판정 상태 키 — 구간·충족 여부·85k 승인 반영 여부가 바뀔 때만 배지 등장 애니메이션을 다시 재생하기 위해 사용
function selfPayStandardKey(std) {
    return std ? `${std.tier}|${std.ok ? 1 : 0}|${std.approved ? 1 : 0}` : '';
}

// 판정 상태: 'ok'(충족) / 'approved'(미달이지만 관리자 85k 승인 클럽) / 'ng'(불충족)
function selfPayStandardState(std) {
    return std.ok ? 'ok' : (std.approved ? 'approved' : 'ng');
}

// 최소 자부담 미달의 유일한 예외 (v1.7.157): 관리자가 [클럽 관리]에서 "85,000원 초과 지원"을 승인한 클럽
// (이사진 승인 팝업 답변은 예외가 아님) — 승인은 정산 확정 시 자동 해제되는 1회성
// 클럽 찾는 방식은 비용 입력 폼의 85k 검사(init-expense-form.js)와 동일: clubId 우선, 없으면 클럽명
function isOverLimitClubApproved(state) {
    const registry = state.clubRegistry || {};
    const club = (state.clubId && registry[state.clubId])
        ? registry[state.clubId]
        : (state.clubName ? Object.values(registry).find(c => c && c.name === state.clubName) : null);
    if (club && club.allowOverLimitSupport) return true;
    return Boolean(state.editingHistoryId && state._editingOverLimitApproved);
}

// 구간 기준 충족/불충족 한 줄 (결과 화면·입력 미리보기 공통)
// 예) "나구간 · 행사비 기준 자부담 20.2% [충족]" — 최소 기준 금액은 마우스를 올리면 보이는 설명(title)으로
// 85k 승인 클럽의 미달은 빨간 "불충족" 대신 파란 "관리자 85k 승인" 배지
// 내용은 숫자와 고정 문구뿐이라 innerHTML 로 넣어도 안전함
function selfPayStandardHtml(std, pop) {
    const fmt = v => SettlementCalculator.formatCurrency(v);
    const state = selfPayStandardState(std);
    const tip = `최소 자부담 ${fmt(std.minTotal)} (행사비의 ${std.minRatio}%) · 실제 ${fmt(std.actual)}` +
        (state === 'approved' ? ` · 최소보다 ${fmt(std.shortBy)} 적지만 관리자 85,000원 초과 지원 승인 클럽` : '');
    const label = state === 'ok' ? '✔ 충족' : (state === 'approved' ? '✔ 관리자 85k 승인' : '✖ 불충족');
    const badge = `<span class="std-badge ${state}${pop ? ' pop' : ''}">${label}</span>`;
    const short = state === 'ng' ? ` <span class="std-short">(${fmt(std.shortBy)} 부족)</span>` : '';
    return `<span class="std-line" title="${tip}">${std.tier}구간 · 행사비 기준 자부담 <strong>${std.actualRatio}%</strong> ${badge}${short}</span>`;
}

// 결과 화면 판정 줄 갱신. approved: 85k 승인 클럽인지 (isOverLimitClubApproved)
// 반환: { std, changed } — changed 는 구간·충족·승인 반영 여부가 직전과 달라졌는지
function updateSelfPayStandardStatus(result, finalSelfPay, rules, approved) {
    const el = document.getElementById('result-self-pay-standard');
    const std = getSelfPayStandard(result, finalSelfPay, rules);
    if (std) std.approved = !std.ok && Boolean(approved);
    if (!el) return { std, changed: false };
    if (!std) {
        el.classList.add('hidden');
        el.textContent = '';
        el.classList.remove('ok', 'ng', 'approved');
        el.dataset.stdKey = '';
        return { std, changed: false };
    }
    const key = selfPayStandardKey(std);
    const changed = el.dataset.stdKey !== key;
    el.dataset.stdKey = key;
    el.innerHTML = selfPayStandardHtml(std, changed);
    const state = selfPayStandardState(std);
    ['ok', 'ng', 'approved'].forEach(c => el.classList.toggle(c, c === state));
    el.classList.remove('hidden');
    return { std, changed };
}

// 최소 자부담 미달 안내 팝업
function showSelfPayShortfallAlert(std, isEditMode) {
    if (!std || std.ok) return;
    const fmt = v => SettlementCalculator.formatCurrency(v);
    const tail = isEditMode
        ? '이미 확정된 과거 정산을 수정 중이라 [수정 완료]는 막지 않습니다. 내용을 다시 확인해 주세요.'
        : '최소 기준을 충족할 때까지 [정산 완료] 버튼이 비활성화됩니다.';
    const msg =
        `정산 구간 기준 최소 자부담에 미달합니다.\n\n` +
        `• 정산 구간: ${std.tier}구간 (1인 행사비 ${fmt(std.perPersonEventCost)})\n` +
        `• 최소 자부담: ${fmt(std.minTotal)} (행사비의 ${std.minRatio}%)\n` +
        `• 현재 자부담: ${fmt(std.actual)} (행사비의 ${std.actualRatio}%)\n` +
        `• 부족 금액: ${fmt(std.shortBy)}\n\n` +
        `비용 항목의 개인카드(자부담) 금액을 늘리거나 법인카드 금액을 줄여 주세요.\n\n` +
        tail;
    if (typeof showAlertModal === 'function') showAlertModal(msg, '자부담 최소 기준 미달', '⚠️');
    else alert(msg);
}

Object.assign(AppState, {
    // 구간 기준 최소 자부담 판정 반영 (v1.7.155) — render() 와 총 자부담 직접 수정 경로 공통
    // 미달이면: 판정이 바뀐 순간 안내 팝업, 정산 완료 버튼 비활성화
    // 예외(v1.7.157): 관리자 85k 승인 클럽은 미달이어도 막지 않음 (이사진 승인 팝업 답변은 예외 아님)
    // 이미 확정된 과거 이력 수정 중에는 안내만 하고 막지는 않는다
    applySelfPayStandard(result, finalSelfPay) {
        const { std, changed } = updateSelfPayStandardStatus(result, finalSelfPay, this.rules, isOverLimitClubApproved(this));
        const isEditMode = Boolean(this.editingHistoryId);
        const shortfall = Boolean(std && !std.ok && !std.approved);
        this._selfPayShortfallStd = shortfall ? std : null;
        this._selfPayStandardBlocked = shortfall && !isEditMode;
        if (shortfall && changed) showSelfPayShortfallAlert(std, isEditMode);
    },

    // 정산 완료 / 정산 확정 버튼 활성 상태: 클럽 미선택 또는 최소 자부담 미달(85k 승인 클럽 제외) 시 비활성화
    syncSettlementActionButtons() {
        const hasClubSelected = this.hasSelectedClub();
        const stdBlocked = Boolean(this._selfPayStandardBlocked);
        // 지난 연도 조회 중에는 정산 완료·확정 불가 (v1.7.160 — 지난 연도는 조회 전용)
        const pastYearView = ClubYearLedger.isPastYear(this.getActiveQueryYear ? this.getActiveQueryYear() : new Date().getFullYear());
        const title = !hasClubSelected
            ? '먼저 상단에서 정산할 클럽을 선택해 주세요.'
            : (pastYearView ? '지난 연도 자료는 조회 전용입니다. 상단 조회 연도를 올해로 바꿔 주세요.'
                : (stdBlocked ? '정산 구간 기준 최소 자부담에 미달해 정산을 완료할 수 없습니다. 자부담 금액을 확인해 주세요.' : ''));
        ['send-email-btn', 'finalize-settlement-btn'].forEach(id => {
            const btn = document.getElementById(id);
            if (!btn) return;
            btn.disabled = !hasClubSelected || stdBlocked || pastYearView;
            btn.title = title;
        });
    },

    render() {
        if (Array.isArray(this.attendees)) {
            this.memberCount = this.attendees.length;
        }
        const result = SettlementCalculator.calculate(
            this.memberCount,
            this.expenseItems,
            this.previousPrizeTotal,
            this.rules
        );

        // 검증 실패 시 UI 경고 표시
        const calcErrBanner = document.getElementById('calc-validation-error-banner');
        if (calcErrBanner) {
            if (result._validation && !result._validation.valid) {
                calcErrBanner.textContent = '⚠️ 계산 오류 감지: ' + result._validation.errors.join(' / ');
                calcErrBanner.classList.remove('hidden');
            } else {
                calcErrBanner.classList.add('hidden');
            }
        }

        // 실제 자부담: 수동 오버라이드 중이면 그 값, 아니면 항목별 개인카드 합계(itemSelfPay) 기준 (v1.6.215+)
        const finalSelfPay = this.selfPayManuallyOverridden ? this.lastCalculatedSelfPay : Math.round(result.itemSelfPay);
        const finalSupport = result.totalCost - finalSelfPay;

        // Update Results UI
        document.getElementById('result-final-support').textContent = SettlementCalculator.formatCurrency(finalSupport);

        const selfPaySpan = document.getElementById('result-total-self-pay');
        if (selfPaySpan) {
            selfPaySpan.textContent = SettlementCalculator.formatCurrency(finalSelfPay);
        }
        const selfPayInput = document.getElementById('result-total-self-pay-input');
        if (selfPayInput) {
            selfPayInput.value = formatAmount(finalSelfPay);
            if (!this.selfPayManuallyOverridden) this.lastCalculatedSelfPay = finalSelfPay;
        }

        // 인당 자부담 비용: 큰 숫자는 구간표 기준, 실제 1인 부담은 다를 때만 아래 줄에 표시 (v1.7.117)
        updatePerPersonSelfPayDisplay(result, finalSelfPay, this.memberCount);
        document.getElementById('result-self-pay-ratio').textContent = `${(result.totalCost > 0 ? (finalSelfPay / result.totalCost * 100) : 0).toFixed(1)}%`;
        // 구간 기준 최소 자부담 판정 → 미달(승인 예외 제외)이면 안내 팝업 + 정산 완료 버튼 비활성화 (v1.7.155)
        this.applySelfPayStandard(result, finalSelfPay);
        document.getElementById('result-total-cost').textContent = SettlementCalculator.formatCurrency(result.totalCost);
        document.getElementById('result-event-cost').textContent = SettlementCalculator.formatCurrency(result.eventCost);
        document.getElementById('result-facility-cost').textContent = SettlementCalculator.formatCurrency(result.facilityCost);
        document.getElementById('result-prize-cost').textContent = SettlementCalculator.formatCurrency(result.prizeCost);
        document.getElementById('result-per-person-event-cost').textContent = SettlementCalculator.formatCurrency(result.perPersonEventCost);

        const clubBudget = this.getClubBudget();
        const clubUsed = this.getClubUsedBudget();

        // 잔여 예산 기준 연도 = 정산 날짜 연도 (v1.7.159) — 작년 날짜 정산은 작년 배정 예산·사용액으로 계산
        const budgetYearTag = document.getElementById('result-budget-year-tag');
        if (budgetYearTag) budgetYearTag.textContent = `(${ClubYearLedger.settlementYear()}년 기준)`;
        // 정산 날짜 아래 "정산이력이 있는 날짜입니다." 표시 갱신
        if (typeof this.updateSettlementDateDupHint === 'function') this.updateSettlementDateDupHint();

        const remainingBudgetRow = document.getElementById('result-club-remaining-budget');
        if (remainingBudgetRow) {
            if (clubBudget > 0) {
                remainingBudgetRow.closest('.detail-row').classList.remove('hidden');
                const remaining = clubBudget - clubUsed;
                remainingBudgetRow.textContent = SettlementCalculator.formatCurrency(remaining);
                remainingBudgetRow.style.color = remaining < 0 ? 'var(--warning-text)' : 'var(--color-secondary)';
            } else {
                remainingBudgetRow.closest('.detail-row').classList.add('hidden');
            }
        }

        // Budget remaining calculation
        const budgetSection = document.getElementById('budget-result-section');
        if (budgetSection) {
            if (clubBudget > 0) {
                const prevRemaining = clubBudget - clubUsed;
                const afterRemaining = prevRemaining - finalSupport;
                budgetSection.classList.remove('hidden');
                document.getElementById('result-prev-remaining').textContent = SettlementCalculator.formatCurrency(prevRemaining);
                document.getElementById('result-this-support-sub').textContent = SettlementCalculator.formatCurrency(finalSupport);
                document.getElementById('result-after-remaining').textContent = SettlementCalculator.formatCurrency(afterRemaining);
                document.getElementById('result-after-remaining').style.color = afterRemaining >= 0 ? 'var(--color-secondary)' : 'var(--warning-text)';
                this.updateClubBudgetProgress(clubBudget, clubUsed, finalSupport);
            } else {
                budgetSection.classList.add('hidden');
                this.updateClubBudgetProgress(0, 0, 0);
            }
        }

        // 클럽 미선택 시 정산 완료 / 정산 확정 버튼 비활성화
        // + 구간 기준 최소 자부담 미달(승인 예외 제외) 시에도 비활성화 (v1.7.155)
        this.syncSettlementActionButtons();

        // Event photo display
        const eventPhotoPreview = document.getElementById('event-photo-preview');
        if (eventPhotoPreview) {
            const photos = this.eventPhotos || [];
            if (photos.length > 0) {
                eventPhotoPreview.innerHTML = photos.map((src, idx) =>
                    `<div style="position:relative;display:inline-block;margin:0.2rem;"><img src="${safeImageSrc(src)}" alt="행사 사진 ${idx+1}" style="height:90px;width:auto;border-radius:8px;object-fit:cover;display:block;"><button type="button" class="del-event-photo-btn" data-pidx="${idx}" style="position:absolute;top:3px;right:3px;background:rgba(239,68,68,0.9);border:none;color:#fff;border-radius:50%;width:20px;height:20px;font-size:12px;cursor:pointer;font-weight:bold;line-height:1;">&times;</button></div>`
                ).join('');
                eventPhotoPreview.classList.remove('hidden');
            } else {
                eventPhotoPreview.innerHTML = '';
                eventPhotoPreview.classList.add('hidden');
            }
        }

        const memberCountInput = document.getElementById('member-count-input');
        if (memberCountInput) {
            memberCountInput.value = this.memberCount;
        }
        const nonMemberCountInput = document.getElementById('non-member-count-input');
        if (nonMemberCountInput && document.activeElement !== nonMemberCountInput) {
            nonMemberCountInput.value = this.nonMemberCount || 0;
        }
        if (typeof window._renderEventNoteOptions === 'function') {
            window._renderEventNoteOptions();
        }

        // Update Tab badge and list labels
        const badgeCount = document.getElementById('attendee-badge-count');
        if (badgeCount) badgeCount.textContent = this.attendees.length;
        
        const listCount = document.getElementById('attendee-list-count');
        if (listCount) listCount.textContent = this.attendees.length;

        const dirBadgeCount = document.getElementById('directory-badge-count');
        if (dirBadgeCount) {
            // 사번 기준 인원수 — 명부 탭 내부 카운트(dirRows.length)와 동일 기준 (동명이인은 사번마다 1명)
            let dirIdTotal = 0;
            Object.values(this.directory).forEach(v => {
                dirIdTotal += (typeof v === 'object' && Array.isArray(v.ids) && v.ids.length > 0) ? v.ids.length : 1;
            });
            dirBadgeCount.textContent = dirIdTotal;
        }

        // 상품비: 위에는 올해 잔여 한도, 밑에는 누적액 표시 (v1.6.319)
        const prizeInput = document.getElementById('prev-prize-input');
        const prizeRemainingHint = document.getElementById('prize-remaining-hint');
        // 상품비 한도·누적은 상단 조회 연도 기준 (v1.7.160)
        // - 올해: 올해 설정한 한도 + 확정 누적(previousPrizeTotal) + 이번 입력분
        // - 지난 연도: 그 해에 적용한 기준(연도별 설정 → 그 해 이력의 규칙 스냅샷)의 한도 + 그 해 이력 합계 (조회 전용)
        const _prizeViewYear = this.getActiveQueryYear ? this.getActiveQueryYear() : new Date().getFullYear();
        const _prizePastView = ClubYearLedger.isPastYear(_prizeViewYear);
        const _prizeYearTag = document.getElementById('prize-remaining-year-tag');
        if (_prizeYearTag) _prizeYearTag.textContent = `${_prizeViewYear}년 `;
        const _prizeRules = _prizePastView && typeof this.getRulesForYear === 'function'
            ? this.getRulesForYear(_prizeViewYear, this.clubHistory || [])
            : this.rules;
        const _prizeLimit = (_prizeRules && _prizeRules.prizeLimit) || 500000;
        const _sessionPrize = _prizePastView ? 0 : (this.expenseItems || [])
            .filter(i => i.category === ExpenseCategory.PRIZE)
            .reduce((s, i) => s + (i.amount || 0), 0);
        const _priorPrize = _prizePastView
            ? (this.clubHistory || [])
                .filter(e => historyMatchesClub(e, this.clubId, this.clubName) && getHistoryEntryYear(e) === _prizeViewYear)
                .reduce((s, e) => s + getHistoryPrizeCost(e), 0)
            : (this.previousPrizeTotal || 0);

        // 지난 연도 조회 중에는 정산 입력·확정이 불가하다는 안내 (v1.7.160)
        const pastYearBanner = document.getElementById('past-year-readonly-banner');
        if (pastYearBanner) {
            if (_prizePastView) {
                pastYearBanner.textContent = `🔒 ${_prizeViewYear}년 자료는 조회 전용입니다. 새 정산·수정·삭제는 상단 조회 연도를 ${new Date().getFullYear()}년으로 바꾼 뒤 진행해 주세요.`;
                pastYearBanner.classList.remove('hidden');
            } else {
                pastYearBanner.textContent = '';
                pastYearBanner.classList.add('hidden');
            }
        }
        const _prizeLeft = Math.max(0, _prizeLimit - _priorPrize - _sessionPrize);

        if (prizeInput) {
            prizeInput.value = formatAmount(_prizeLeft);
            prizeInput.style.color = _prizeLeft <= 0 ? 'var(--warning-text, #ef4444)' : '';
        }

        if (prizeRemainingHint) {
            if (_sessionPrize > 0) {
                prizeRemainingHint.textContent = `🎁 기존 누적 ${formatAmount(_priorPrize)}원 + 이번 ${formatAmount(_sessionPrize)}원 = 누적액 ${formatAmount(_priorPrize + _sessionPrize)}원 (연 한도 ${formatAmount(_prizeLimit)}원)`;
            } else {
                prizeRemainingHint.textContent = `🎁 기존 상품비 누적액: ${formatAmount(_priorPrize)}원 (연 한도 ${formatAmount(_prizeLimit)}원)`;
            }
            prizeRemainingHint.style.color = 'var(--text-secondary, #64748b)';
        }

        // Update Warnings UI
        const warningsCard = document.getElementById('warnings-card');
        const warningsList = document.getElementById('warnings-list');
        if (!warningsList || !warningsCard) return;
        warningsList.innerHTML = '';

        if (result.warnings.length > 0) {
            result.warnings.forEach(warning => {
                const li = document.createElement('li');
                li.textContent = warning;
                warningsList.appendChild(li);
            });
            warningsCard.classList.remove('hidden');
        } else {
            warningsCard.classList.add('hidden');
        }

        // Update Expense List UI
        const listContainer = document.getElementById('expenses-list');
        listContainer.innerHTML = '';

        if (this.expenseItems.length === 0) {
            listContainer.innerHTML = `
                <div class="empty-state">
                    <span class="empty-icon">💨</span>
                    <p>${t('empty.expenses')}</p>
                </div>
            `;
        } else {
            this.expenseItems.forEach(item => {
                const row = document.createElement('div');
                row.className = 'expense-row';
                row.style.cursor = 'pointer';
                
                let receiptControlHtml = '';
                if (item.corporateReceiptImage || item.personalReceiptImage) {
                    receiptControlHtml = '';
                    if (item.corporateReceiptImage) {
                        receiptControlHtml += `
                            <div class="receipt-preview-wrapper" style="position: relative; display: inline-block; margin-right: 0.4rem;">
                                <img src="${safeImageSrc(item.corporateReceiptImage)}" class="receipt-thumbnail" alt="법인카드 영수증 미리보기" data-desc="${this.escapeHtml(item.description)} (법인카드)">
                                <span style="position:absolute; bottom:-2px; left:-2px; background:rgba(15,23,42,0.85); color:#fff; font-size:9px; padding:0 3px; border-radius:4px; line-height:1.3;">법인</span>
                                <button class="btn-delete-receipt-only" data-id="${this.escapeHtml(item.id)}" data-type="corporate" title="법인카드 영수증 삭제" style="position: absolute; top: -5px; right: -5px; background: rgba(239, 68, 68, 0.95); border: none; color: white; border-radius: 50%; width: 16px; height: 16px; font-size: 10px; display: flex; align-items: center; justify-content: center; cursor: pointer; line-height: 1; font-weight: bold; box-shadow: 0 2px 4px rgba(0,0,0,0.3); transition: var(--transition-smooth);">&times;</button>
                            </div>
                        `;
                    }
                    if (item.personalReceiptImage) {
                        receiptControlHtml += `
                            <div class="receipt-preview-wrapper" style="position: relative; display: inline-block; margin-right: 0.5rem;">
                                <img src="${safeImageSrc(item.personalReceiptImage)}" class="receipt-thumbnail" alt="개인카드 영수증 미리보기" data-desc="${this.escapeHtml(item.description)} (개인카드)">
                                <span style="position:absolute; bottom:-2px; left:-2px; background:rgba(15,23,42,0.85); color:#fff; font-size:9px; padding:0 3px; border-radius:4px; line-height:1.3;">개인</span>
                                <button class="btn-delete-receipt-only" data-id="${this.escapeHtml(item.id)}" data-type="personal" title="개인카드 영수증 삭제" style="position: absolute; top: -5px; right: -5px; background: rgba(239, 68, 68, 0.95); border: none; color: white; border-radius: 50%; width: 16px; height: 16px; font-size: 10px; display: flex; align-items: center; justify-content: center; cursor: pointer; line-height: 1; font-weight: bold; box-shadow: 0 2px 4px rgba(0,0,0,0.3); transition: var(--transition-smooth);">&times;</button>
                            </div>
                        `;
                    }
                } else if (item.receiptImage) {
                    receiptControlHtml = `
                        <div class="receipt-preview-wrapper" style="position: relative; display: inline-block; margin-right: 0.5rem;">
                            <img src="${safeImageSrc(item.receiptImage)}" class="receipt-thumbnail" alt="영수증 미리보기" data-desc="${this.escapeHtml(item.description)}">
                            <button class="btn-delete-receipt-only" data-id="${this.escapeHtml(item.id)}" title="영수증만 삭제" style="position: absolute; top: -5px; right: -5px; background: rgba(239, 68, 68, 0.95); border: none; color: white; border-radius: 50%; width: 16px; height: 16px; font-size: 10px; display: flex; align-items: center; justify-content: center; cursor: pointer; line-height: 1; font-weight: bold; box-shadow: 0 2px 4px rgba(0,0,0,0.3); transition: var(--transition-smooth);">&times;</button>
                        </div>
                    `;
                } else {
                    receiptControlHtml = `<span style="font-size:0.7rem; color:var(--text-muted); opacity:0.6; margin-right:0.4rem;">영수증을 첨부하세요</span>`;
                }

                row.innerHTML = `
                    <div class="expense-row-left">
                        <span class="expense-row-title">${this.escapeHtml(item.description)}</span>
                        <div class="expense-row-meta">
                            <span class="expense-category-badge">${this.escapeHtml(categoryNameMap[item.category] || '미분류')}</span>
                        </div>
                    </div>
                    <div class="expense-row-right">
                        ${receiptControlHtml}
                        <span class="expense-row-amount" style="margin-right: 0.5rem;">${SettlementCalculator.formatCurrency(item.amount)}</span>
                        <button class="btn-delete" data-id="${this.escapeHtml(item.id)}" aria-label="삭제">&times;</button>
                    </div>
                `;
                listContainer.appendChild(row);
            });

            // Bind click handlers to receipt thumbnails
            listContainer.querySelectorAll('.receipt-thumbnail').forEach(img => {
                img.addEventListener('click', (e) => {
                    const src = e.target.getAttribute('src');
                    const desc = e.target.getAttribute('data-desc');
                    
                    const modal = document.getElementById('receipt-modal');
                    const modalImg = document.getElementById('modal-img');
                    const captionText = document.getElementById('modal-caption');
                    
                    if (modal && modalImg && captionText) {
                        modal.classList.remove('hidden');
                        modalImg.src = src;
                        captionText.textContent = desc ? `${desc} 영수증` : '영수증 원본';
                    }
                });
            });


            // Bind click handlers to delete receipt only buttons
            listContainer.querySelectorAll('.btn-delete-receipt-only').forEach(button => {
                button.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const itemId = parseInt(button.getAttribute('data-id'), 10);
                    if (itemId) {
                        const index = this.expenseItems.findIndex(item => item.id === itemId);
                        if (index !== -1) {
                            const type = button.getAttribute('data-type');
                            const item = this.expenseItems[index];
                            if (type === 'corporate') {
                                item.corporateReceiptImage = null;
                            } else if (type === 'personal') {
                                item.personalReceiptImage = null;
                            } else {
                                item.receiptImage = null;
                            }
                            this.save();
                            this.render();
                        }
                    }
                });
            });

            // Bind row click handler for edit mode
            listContainer.querySelectorAll('.expense-row').forEach((row, idx) => {
                row.addEventListener('click', (e) => {
                    if (e.target.closest('button') || e.target.closest('input') || e.target.closest('label') || e.target.closest('.receipt-thumbnail')) {
                        return;
                    }
                    const item = this.expenseItems[idx];
                    if (item) {
                        this.startEditExpense(item.id);
                    }
                });
            });

            // Bind click handlers to delete buttons
            listContainer.querySelectorAll('.btn-delete').forEach(button => {
                button.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const id = parseInt(button.getAttribute('data-id'), 10);
                    const item = this.expenseItems.find(i => i.id === id);
                    const label = item ? item.description : '이 항목';
                    showConfirmModal(`'${label}'을(를) 삭제하시겠습니까?`, () => {
                        this.deleteExpense(id);
                        if (typeof window._syncPrizeTotalFromItems === 'function') window._syncPrizeTotalFromItems();
                    });
                });
            });
        }

        // Update Attendee List UI
        const attendeesContainer = document.getElementById('attendees-container');
        if (attendeesContainer) {
            attendeesContainer.innerHTML = '';

            if (this.attendees.length === 0) {
                attendeesContainer.innerHTML = `
                    <div class="empty-state">
                        <span class="empty-icon">👥</span>
                        <p>${t('empty.attendees')}</p>
                    </div>
                `;
            } else {
                const maxAttendanceCount = this.getMaxDirectoryAttendanceCount();
                this.attendees.forEach(att => {
                    const row = document.createElement('div');
                    row.className = 'expense-row';
                    row.style.cursor = 'pointer';

                    const attEntry = this.directory[att.name];
                    const attCount = (attEntry && typeof attEntry === 'object' && attEntry.counts && att.employeeId)
                        ? (attEntry.counts[att.employeeId] || 0)
                        : 0;
                    const isAttTopRank = maxAttendanceCount > 0 && attCount === maxAttendanceCount;
                    const attCrownHtml = isAttTopRank
                        ? `<span class="crown-badge" title="올해 최다 참석 1위 왕관 (${attCount}회)" style="font-size: 1rem; line-height: 1; margin-right: 0.25rem; filter: drop-shadow(0 1px 2px rgba(234, 179, 8, 0.5));">👑</span>`
                        : '';

                    row.innerHTML = `
                        <div class="expense-row-left">
                            <span class="expense-row-title" style="display:inline-flex; align-items:center;">
                                ${attCrownHtml}<strong>${this.escapeHtml(att.name)}</strong>
                            </span>
                            <div class="expense-row-meta">
                                <span class="expense-category-badge">사번: ${this.escapeHtml(att.employeeId)}</span>
                                ${isAttTopRank ? `<span style="font-size: 0.72rem; color: #b45309; font-weight: 700; margin-left: 0.3rem;">(👑 최다 참석 1위: ${attCount}회)</span>` : ''}
                            </div>
                        </div>
                        <div class="expense-row-right">
                            <button class="btn-delete-attendee btn-delete" data-id="${this.escapeHtml(att.id)}" aria-label="삭제">&times;</button>
                        </div>
                    `;
                    attendeesContainer.appendChild(row);
                });

                // Bind row click handler for edit attendee mode
                attendeesContainer.querySelectorAll('.expense-row').forEach((row, idx) => {
                    row.addEventListener('click', (e) => {
                        if (e.target.closest('button')) {
                            return;
                        }
                        const att = this.attendees[idx];
                        if (att) {
                            this.startEditAttendee(att.id);
                        }
                    });
                });

                // Bind click handlers to delete attendee buttons
                attendeesContainer.querySelectorAll('.btn-delete-attendee').forEach(button => {
                    button.addEventListener('click', (e) => {
                        e.stopPropagation();
                        const id = parseInt(button.getAttribute('data-id'), 10);
                        const att = this.attendees.find(a => a.id === id);
                        const label = att ? att.name : '이 참석자';
                        showConfirmModal(`'${label}'을(를) 참석자 목록에서 삭제하시겠습니까?`, () => {
                            this.deleteAttendee(id);
                        });
                    });
                });
            }
        }

        // Update Cumulative Directory Database UI
        const directoryCount = document.getElementById('directory-count');
        const directoryParticipantBadge = document.getElementById('directory-participant-badge');
        const directoryContainer = document.getElementById('directory-container');
        
        if (directoryCount && directoryContainer) {
            const dirNames = Object.keys(this.directory);
            directoryContainer.innerHTML = '';

            if (dirNames.length === 0) {
                directoryCount.textContent = 0;
                if (directoryParticipantBadge) directoryParticipantBadge.textContent = '행사 참여 0명';
                directoryContainer.innerHTML = `
                    <div class="empty-state" style="padding: 1rem 0;">
                        <p style="font-size: 0.8rem;">${t('empty.directory')}</p>
                    </div>
                `;
            } else {
                // ids[]가 여러 개면 사번마다 별도 행으로 만들고, 상단 조회 연도(_selectedQueryYear) 기준 참석 횟수를 표시
                const realCurrentYear = new Date().getFullYear();
                const activeQueryYear = (typeof _selectedQueryYear !== 'undefined' && _selectedQueryYear)
                    ? String(_selectedQueryYear)
                    : String(realCurrentYear);
                const dirYearLabel = activeQueryYear === 'ALL'
                    ? '전체 누적'
                    : (Number(activeQueryYear) === realCurrentYear ? '올해 누적' : `${activeQueryYear}년 누적`);
                const dirRows = [];
                dirNames.forEach(name => {
                    const entry = this.directory[name];
                    const ids = (typeof entry === 'object' && Array.isArray(entry.ids) && entry.ids.length > 0)
                        ? entry.ids.map(String)
                        : [String(typeof entry === 'object' ? entry.id : entry)];
                    ids.forEach(id => {
                        let countValue = 0;
                        if (this._directoryCountsByYear) {
                            if (activeQueryYear === 'ALL') {
                                Object.values(this._directoryCountsByYear).forEach(yMap => {
                                    countValue += (yMap && yMap[id]) ? yMap[id] : 0;
                                });
                            } else {
                                countValue = (this._directoryCountsByYear[activeQueryYear] && this._directoryCountsByYear[activeQueryYear][id]) || 0;
                            }
                        } else if (activeQueryYear === String(realCurrentYear) || activeQueryYear === 'ALL') {
                            countValue = (typeof entry === 'object' && entry.counts) ? (entry.counts[id] || 0) : 0;
                        }
                        dirRows.push({ name, id, count: Number(countValue) || 0 }); // 숫자로만 표시 (화면 HTML 삽입 방지, v1.7.194)
                    });
                });
                // 사번 각자의 참석 횟수 기준 내림차순 — 동명이인이 한 명만 참석해도 다른 사번이 따라 올라오지 않음
                dirRows.sort((a, b) => {
                    if (b.count !== a.count) return b.count - a.count;
                    return a.name.localeCompare(b.name, 'ko') || a.id.localeCompare(b.id);
                });
                directoryCount.textContent = dirRows.length;
                if (directoryParticipantBadge) {
                    const participantCount = dirRows.filter(r => r.count > 0).length;
                    const pct = dirRows.length > 0 ? Math.round((participantCount / dirRows.length) * 1000) / 10 : 0;
                    directoryParticipantBadge.textContent = `행사 참여 ${participantCount}명 (${pct}%)`;
                }

                // 최다 참석 횟수 (1회 이상 참석자 중에서 1위 판정, 공동 1등 포함)
                const maxAttendanceCount = (dirRows.length > 0 && dirRows[0].count > 0) ? dirRows[0].count : 0;

                // v1.7.184: 명부 이름 수정·삭제는 회원에게도 허용 (변경 내용은 감사 로그에 기록)
                const canDeleteDir = true;
                const ONE_DAY_MS = 24 * 60 * 60 * 1000;
                const nowTime = Date.now();

                dirRows.forEach(({ name, id, count: countValue }) => {
                    const isTopRank = maxAttendanceCount > 0 && countValue === maxAttendanceCount;

                    const row = document.createElement('div');
                    row.className = 'expense-row' + (isTopRank ? ' top-attendee-row' : '');
                    row.dataset.dirName = name;
                    row.dataset.dirId = id;
                    row.style.padding = '0.5rem 0.75rem';
                    row.style.cursor = 'pointer';
                    if (isTopRank) {
                        row.style.background = 'linear-gradient(135deg, rgba(245, 158, 11, 0.09), rgba(251, 191, 36, 0.04))';
                        row.style.borderColor = 'rgba(245, 158, 11, 0.45)';
                        row.style.boxShadow = '0 0 10px rgba(245, 158, 11, 0.15)';
                    }

                    const entry = this.directory[name];
                    let regTime = (typeof entry === 'object' && entry.createdAts) ? (entry.createdAts[id] || 0) : 0;
                    if (!regTime && typeof entry === 'object' && entry.createdAt) {
                        regTime = entry.createdAt;
                    }
                    if (!regTime) {
                        try {
                            const cached = localStorage.getItem(`dir_reg_${name}_${id}`);
                            if (cached) regTime = Number(cached) || 0;
                        } catch (e) {}
                    }
                    const isNew = regTime > 0 && (nowTime - regTime < ONE_DAY_MS);
                    const newBadgeHtml = isNew
                        ? `<span class="badge-new-dir" style="padding: 0.2rem 0.5rem; font-size: 0.72rem; font-weight: 700; color: #38bdf8; background: rgba(56, 189, 248, 0.15); border: 1px solid rgba(56, 189, 248, 0.35); border-radius: 6px; letter-spacing: -0.02em; display: inline-flex; align-items: center; gap: 0.25rem;">✨ 신규 등록</span>`
                        : '';

                    const deleteDirBtnHtml = canDeleteDir
                        ? `<button class="btn-delete-from-directory btn-delete btn-text-danger" data-name="${this.escapeHtml(name)}" data-id="${this.escapeHtml(id)}" style="padding: 0.5rem; font-size: 1.1rem; width: 32px; height: 32px; display: inline-flex; align-items: center; justify-content: center; border-radius: 50%; background: rgba(239, 68, 68, 0.1); margin-left: 0.5rem;" title="명부에서 삭제">&times;</button>`
                        : '';

                    const crownHtml = isTopRank
                        ? `<span class="crown-badge" title="👑 올해 최다 참석 1위 왕관 (${countValue}회)" style="display: inline-flex; align-items: center; justify-content: center; font-size: 1.05rem; line-height: 1; margin-right: 0.25rem; filter: drop-shadow(0 1px 2px rgba(234, 179, 8, 0.6)); vertical-align: middle;">👑</span>`
                        : '';

                    row.innerHTML = `
                        <div class="expense-row-left">
                            <span class="expense-row-title" style="font-size: 0.88rem; display: inline-flex; align-items: center;">
                                ${crownHtml}<button type="button" class="btn-dir-member-history" data-name="${this.escapeHtml(name)}" data-id="${this.escapeHtml(id)}" data-count="${countValue}" style="background:none; border:none; padding:0; margin:0; font:inherit; font-weight:700; color:inherit; cursor:pointer; text-decoration:underline; text-decoration-style:dotted; text-underline-offset:3px;">${this.escapeHtml(name)}</button>
                                <span class="dir-year-count-badge ${isTopRank ? 'is-top' : ''}">(${dirYearLabel}: ${countValue}회)</span>
                            </span>
                            <span style="font-size: 0.75rem; color: var(--text-secondary);">EMP ID: ${this.escapeHtml(id)}</span>
                        </div>
                        <div class="expense-row-right" style="gap: 0.4rem; align-items: center;">
                            ${isTopRank ? `<span class="badge-top-rank" style="padding: 0.18rem 0.45rem; font-size: 0.68rem; font-weight: 800; color: #b45309; background: rgba(245, 158, 11, 0.16); border: 1px solid rgba(245, 158, 11, 0.4); border-radius: 6px; letter-spacing: -0.02em; display: inline-flex; align-items: center; gap: 0.2rem;">👑 1위</span>` : ''}
                            ${newBadgeHtml}
                            ${deleteDirBtnHtml}
                        </div>
                    `;
                    directoryContainer.appendChild(row);
                });

                // Bind hover + click handlers for member name -> show club attendance breakdown tooltip/modal
                directoryContainer.querySelectorAll('.btn-dir-member-history').forEach(btn => {
                    const mName = btn.getAttribute('data-name');
                    const mId = btn.getAttribute('data-id');
                    const mCount = Number(btn.getAttribute('data-count')) || 0;
                    btn.addEventListener('mouseenter', () => {
                        if (typeof window.showDirMemberHoverTooltip === 'function') {
                            window.showDirMemberHoverTooltip(btn, mName, mId, mCount);
                        }
                    });
                    btn.addEventListener('mouseleave', () => {
                        if (typeof window.hideDirMemberHoverTooltip === 'function') {
                            window.hideDirMemberHoverTooltip();
                        }
                    });
                    btn.addEventListener('click', (e) => {
                        e.stopPropagation();
                        if (typeof window.hideDirMemberHoverTooltip === 'function') window.hideDirMemberHoverTooltip();
                        if (typeof window.openDirMemberClubHistoryModal === 'function') {
                            window.openDirMemberClubHistoryModal(mName, mId, mCount);
                        }
                    });
                });

                // Bind row click handler for edit directory mode
                directoryContainer.querySelectorAll('.expense-row').forEach(row => {
                    row.addEventListener('click', (e) => {
                        if (e.target.closest('button') || e.target.closest('input')) return;
                        const dirName = row.dataset.dirName;
                        const dirId = row.dataset.dirId;
                        if (dirName) this.startEditDirectory(dirName, dirId);
                    });
                });



                // Bind click handlers to delete from directory buttons
                directoryContainer.querySelectorAll('.btn-delete-from-directory').forEach(button => {
                    button.addEventListener('click', (e) => {
                        e.stopPropagation();
                        const name = button.getAttribute('data-name');
                        const id = button.getAttribute('data-id');
                        if (name) showConfirmModal(`'${name}'을(를) 전사원 명부에서 삭제하시겠습니까?`, () => {
                            this.deleteFromDirectory(name, id);
                        });
                    });
                });

                // 현재 검색어가 있는 경우 실시간 필터 적용 유지
                this.filterDirectoryList(this.dirSearchQuery || '');
            }
        }

        // Render Settlement History tab
        const historyContainer = document.getElementById('history-container');
        if (historyContainer) {
            historyContainer.innerHTML = '';
            // clubHistory가 비어 있어도 개인 이력 전체로 되돌아가지 않고 현재 클럽 항목만 표시한다.
            // (해당 클럽 이력이 0건일 때 다른 클럽 이력이 노출되던 회귀 방지)
            const historySource = this.clubHistory.length > 0 ? this.clubHistory : (this.settlementHistory || []);
            const historyList = (this.clubId || this.clubName)
                ? historySource.filter(entry => historyMatchesClub(entry, this.clubId, this.clubName))
                : historySource;
            if (historyList.length === 0) {
                historyContainer.innerHTML = `<div class="empty-state"><span class="empty-icon">📋</span><p>${t('empty.history')}</p></div>`;
            } else if (typeof window.createInlineClubUsageSummary === 'function') {
                // 사용자는 선택한 클럽의 공유 이력을 바로 확인하고, 로그인한 회원은 작성자와 관계없이 수정할 수 있다.
                // 상단 전역 조회 연도(_selectedQueryYear) 기준 자동 필터링
                const userYearSelect = document.getElementById('user-history-year-select');
                const selectedUserYear = (typeof _selectedQueryYear !== 'undefined' && _selectedQueryYear)
                    ? _selectedQueryYear
                    : (userYearSelect ? userYearSelect.value : String(new Date().getFullYear()));
                if (userYearSelect) {
                    userYearSelect.value = selectedUserYear;
                }

                const entriesByClub = new Map();
                historyList.forEach(entry => {
                    const clubName = entry.clubName || t('label.default_club');
                    if (!entriesByClub.has(clubName)) entriesByClub.set(clubName, []);
                    entriesByClub.get(clubName).push(entry);
                });
                const canEditSharedHistory = this.isLoggedIn;

                let renderedCards = 0;
                entriesByClub.forEach((clubEntries, clubName) => {
                    const targetEntries = clubEntries.filter(entry => {
                        if (selectedUserYear === 'ALL') return true;
                        return getHistoryEntryYear(entry) === Number(selectedUserYear);
                    });
                    if (targetEntries.length === 0) return;

                    renderedCards++;
                    const yearLabel = selectedUserYear === 'ALL' ? '전체' : `${selectedUserYear}년`;
                    const clubCard = document.createElement('section');
                    clubCard.className = 'admin-inline-club-usage-card user-inline-club-usage-card';
                    const header = document.createElement('div');
                    header.className = 'admin-inline-club-usage-header';
                    const heading = document.createElement('div');
                    heading.className = 'admin-history-club-heading';
                    const title = document.createElement('strong');
                    title.textContent = `📁 ${clubName} 사용 요약`;
                    const count = document.createElement('span');
                    count.className = 'admin-history-club-count';
                    count.textContent = `${yearLabel} 정산 ${targetEntries.length}건`;
                    heading.append(title, count);

                    const exportUserClubExcelBtn = document.createElement('button');
                    exportUserClubExcelBtn.type = 'button';
                    exportUserClubExcelBtn.className = 'club-history-export-excel-btn user-history-export-excel-btn';
                    exportUserClubExcelBtn.textContent = '📥 전체 요약 엑셀';
                    exportUserClubExcelBtn.title = `${clubName} 정산이력을 일자별 요약 엑셀로 다운로드`;
                    exportUserClubExcelBtn.addEventListener('click', () => {
                        if (typeof window.downloadClubHistoryByDateExcel === 'function') {
                            window.downloadClubHistoryByDateExcel({
                                clubName,
                                entries: targetEntries,
                                yearLabel
                            });
                        }
                    });

                    header.append(heading, exportUserClubExcelBtn);
                    clubCard.append(
                        header,
                        window.createInlineClubUsageSummary(clubName, targetEntries, selectedUserYear === 'ALL' ? '전체' : Number(selectedUserYear), {
                            editableDates: canEditSharedHistory,
                            // 작성자와 상관없이 모든 회원이 해당 건의 엑셀을 다시 다운로드 및 삭제 가능 (삭제 시 감사 로그 자동 기록)
                            excelDownloads: true,
                            deleteEntries: Boolean(AppState.isLoggedIn)
                        })
                    );
                    historyContainer.appendChild(clubCard);
                });
                if (renderedCards === 0) {
                    const emptyLabel = selectedUserYear === 'ALL' ? '등록된' : `${selectedUserYear}년 등록된`;
                    historyContainer.innerHTML = `<div class="empty-state"><span class="empty-icon">📋</span><p>${emptyLabel} 정산 이력이 없습니다.</p></div>`;
                }
            } else {
                // 사용자 이력도 클럽별 그룹으로 표시한다. 현재 선택된 클럽이 하나면 해당 그룹만 보인다.
                const groupContainers = new Map();
                const entriesByClub = new Map();
                historyList.forEach(entry => {
                    const clubName = entry.clubName || t('label.default_club');
                    if (!entriesByClub.has(clubName)) entriesByClub.set(clubName, []);
                    entriesByClub.get(clubName).push(entry);
                });

                entriesByClub.forEach((clubEntries, clubName) => {
                    const group = document.createElement('details');
                    group.className = 'admin-history-club-group user-history-club-group';
                    group.open = true;

                    const summary = document.createElement('summary');
                    const heading = document.createElement('div');
                    heading.className = 'admin-history-club-heading';
                    const title = document.createElement('strong');
                    title.textContent = `📁 ${clubName}`;
                    const count = document.createElement('span');
                    count.className = 'admin-history-club-count';
                    count.textContent = `정산 ${clubEntries.length}건`;
                    heading.append(title, count);

                    const summaryButton = document.createElement('button');
                    summaryButton.type = 'button';
                    summaryButton.className = 'admin-history-club-summary-btn';
                    summaryButton.textContent = '📊 사용 요약';
                    summaryButton.addEventListener('click', event => {
                        event.preventDefault();
                        event.stopPropagation();
                        const currentYear = new Date().getFullYear();
                        const currentYearEntries = clubEntries.filter(entry => getHistoryEntryYear(entry) === currentYear);
                        openClubUsageSummaryModal(clubName, currentYearEntries, currentYear);
                    });
                    summary.append(heading, summaryButton);

                    const list = document.createElement('div');
                    list.className = 'admin-history-club-list';
                    group.append(summary, list);
                    historyContainer.appendChild(group);
                    groupContainers.set(clubName, list);
                });

                historyList.forEach((entry) => {
                    // 정산 날짜(settlementDate) 우선, 없으면 등록 시각(date) 표시
                    let dateStr;
                    if (entry.settlementDate) {
                        const [sy, sm, sd] = entry.settlementDate.split('-');
                        dateStr = this.escapeHtml(`${sy}.${sm}.${sd}`); // 회원이 저장한 값 — HTML 로 넣기 전 이스케이프 (v1.7.194)
                    } else {
                        const d = new Date(entry.date);
                        dateStr = `${d.getFullYear()}.${String(d.getMonth()+1).padStart(2,'0')}.${String(d.getDate()).padStart(2,'0')} ${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`;
                    }
                    const card = document.createElement('div');
                    card.className = 'history-entry';

                    const itemsHtml = (entry.expenseItems || []).map(it => {
                        const categoryLabel = categoryNameMap[it.category] || '미분류';
                        return `<li><span>${this.escapeHtml(it.description)} (${categoryLabel})</span><span style="color:var(--color-secondary)">${SettlementCalculator.formatCurrency(it.amount)}</span></li>`;
                    }).join('');
                    const attendeesHtml = (entry.attendees || []).map(a => {
                        const empIdStr = a.employeeId ? `<span style="font-size:0.68rem;color:var(--text-muted);margin-left:2px;">(${AppState.escapeHtml(String(a.employeeId))})</span>` : '';
                        return `<span class="expense-category-badge">${this.escapeHtml(a.name)}${empIdStr}</span>`;
                    }).join(' ');
                    const attendeeCount = Number.isFinite(Number(entry.memberCount))
                        ? Number(entry.memberCount)
                        : (entry.attendees || []).length;
                    const historyPrizeCost = getHistoryPrizeCost(entry);
                    const prizeSummaryHtml = historyPrizeCost > 0
                        ? `<div class="history-stat history-stat-prize"><span>${t('hist.prize_cost')}</span><strong>${SettlementCalculator.formatCurrency(historyPrizeCost)}</strong></div>`
                        : '';

                    const editedBadge = entry.isEdited
                        ? `<span class="badge-edited">${t('badge.edited')}</span>`
                        : '';
                    // 수정 시각은 날짜+시간 모두 표시
                    const editedAtStr = entry.isEdited && entry.editedAt
                        ? (() => {
                            const ea = new Date(entry.editedAt);
                            const eaStr = `${ea.getFullYear()}.${String(ea.getMonth()+1).padStart(2,'0')}.${String(ea.getDate()).padStart(2,'0')} ${String(ea.getHours()).padStart(2,'0')}:${String(ea.getMinutes()).padStart(2,'0')}`;
                            return ` <span style="font-size:0.75rem;color:var(--text-muted);">(수정: ${eaStr})</span>`;
                        })()
                        : '';

                    // 정산인 표시 (본인이면 '나', 타인이면 이름)
                    const canEditHistory = this.isLoggedIn && !ClubYearLedger.isPastYearEntry(entry);
                    const creatorLabel = entry.creatorName
                        ? `<span style="font-size:0.72rem;color:var(--text-muted);white-space:nowrap;">👤 ${this.escapeHtml(entry.creatorName)}</span>`
                        : '';

                    // 로그인한 회원은 선택한 클럽의 공유 이력을 수정할 수 있다. 삭제는 관리자 전용이다.
                    const editBtnHtml = canEditHistory
                        ? `<button class="btn-edit-history" data-id="${this.escapeHtml(entry.id)}" style="font-size:0.75rem;padding:0.2rem 0.6rem;background:rgba(99,102,241,0.15);border:1px solid rgba(99,102,241,0.4);color:#a5b4fc;border-radius:0.3rem;cursor:pointer;white-space:nowrap;">✏️ ${t('btn.edit')}</button>`
                        : '';

                    card.innerHTML = `
                        <div class="history-header">
                            <div style="display:flex;align-items:center;gap:0.4rem;flex-wrap:wrap;">
                                <span class="history-date">${dateStr}</span>
                                <!-- 클럽명은 상단 그룹 헤더에서 표시 -->
                                ${creatorLabel}
                                ${editedBadge}${editedAtStr}
                            </div>
                            <div style="display:flex;gap:0.3rem;flex-shrink:0;">
                                <button class="btn-download-history" data-id="${this.escapeHtml(entry.id)}" style="font-size:0.75rem;padding:0.2rem 0.6rem;background:rgba(16,185,129,0.15);border:1px solid rgba(16,185,129,0.4);color:#6ee7b7;border-radius:0.3rem;cursor:pointer;white-space:nowrap;">📥 엑셀</button>
                                ${editBtnHtml}
                            </div>
                        </div>
                        <div class="history-summary">
                            <div class="history-stat"><span>${t('hist.attendees')}</span><strong>${attendeeCount}${t('unit.person')}</strong></div>
                            <div class="history-stat"><span>${t('hist.total_cost')}</span><strong>${SettlementCalculator.formatCurrency(entry.totalCost)}</strong></div>
                            <div class="history-stat"><span>${t('hist.final_support')}</span><strong style="color:var(--color-secondary)">${SettlementCalculator.formatCurrency(entry.finalSupportAmount)}</strong></div>
                            <div class="history-stat selfpay-calc-trigger" data-selfpay-entry-id="${this.escapeHtml(entry.id)}" title="클릭하여 자부담 정산기 열기"><span>${t('hist.self_pay')} 🧮</span><strong style="color:var(--warning-text)">${SettlementCalculator.formatCurrency(entry.totalSelfPay)}</strong></div>
                            ${prizeSummaryHtml}
                        </div>
                        <details class="history-details">
                            <summary>${t('hist.view_details')}</summary>
                            <ul class="history-items">${itemsHtml || `<li>${t('hist.no_items')}</li>`}</ul>
                            <details class="history-attendees-details">
                                <summary>참석자 명단 (${attendeeCount}${t('unit.person')})</summary>
                                <div class="history-attendee-list">${attendeesHtml || t('hist.no_attendees')}</div>
                            </details>
                        </details>
                    `;
                    const clubName = entry.clubName || t('label.default_club');
                    const targetContainer = groupContainers.get(clubName) || historyContainer;
                    targetContainer.appendChild(card);
                });

                // 자부담 금액 클릭 -> 자부담 더치페이 정산기 모달 오픈
                historyContainer.querySelectorAll('[data-selfpay-entry-id]').forEach(el => {
                    el.addEventListener('click', (e) => {
                        e.stopPropagation();
                        const id = Number(el.getAttribute('data-selfpay-entry-id'));
                        const entry = historyList.find(it => Number(it.id) === id);
                        if (entry && typeof window.openSelfPaySplitterModal === 'function') {
                            window.openSelfPaySplitterModal(entry);
                        }
                    });
                });

                // 엑셀 다운로드 버튼 이벤트
                historyContainer.querySelectorAll('.btn-download-history').forEach(btn => {
                    btn.addEventListener('click', async () => {
                        const id = Number(btn.getAttribute('data-id'));
                        const entry = historyList.find(e => e.id === id);
                        if (!entry) return;
                        btn.disabled = true;
                        btn.textContent = '⏳';
                        try {
                            await AppState.downloadHistoryExcel(entry);
                        } finally {
                            btn.disabled = false;
                            btn.textContent = '📥 엑셀';
                        }
                    });
                });

                // 수정 버튼 이벤트 (본인 항목만 렌더링됨)
                historyContainer.querySelectorAll('.btn-edit-history').forEach(btn => {
                    btn.addEventListener('click', () => {
                        const id = Number(btn.getAttribute('data-id'));
                        const entry = AppState.settlementHistory.find(e => e.id === id);
                        if (entry) AppState.loadHistoryEntryForEdit(entry);
                    });
                });
            }
        }

        // 정적 data-i18n 요소 동기화 (언어 변경 시 즉시 반영)
        if (typeof applyTranslations === 'function') applyTranslations();
        if (typeof updatePendingSelfPayPreview === 'function') updatePendingSelfPayPreview();
    },

    updateClubBudgetProgress(clubBudget, clubUsed, finalSupport) {
        const cardEl = document.getElementById('club-budget-progress-card');
        if (!cardEl) return;
        if (!this.hasSelectedClub() || !clubBudget || clubBudget <= 0) {
            cardEl.classList.add('hidden');
            return;
        }
        cardEl.classList.remove('hidden');

        const nameEl = document.getElementById('club-progress-name');
        const barPrevEl = document.getElementById('club-progress-bar-prev');
        const barThisEl = document.getElementById('club-progress-bar-this');
        const pctEl = document.getElementById('club-progress-pct');
        const totalEl = document.getElementById('club-progress-total');
        const usedEl = document.getElementById('club-progress-used');
        const remainingEl = document.getElementById('club-progress-remaining');

        let clubName = '';
        if (this.clubRegistry && this.clubId && this.clubRegistry[this.clubId]) {
            clubName = this.clubRegistry[this.clubId].name || '';
        }
        if (!clubName) clubName = this.clubName || '클럽';

        // 클럽 고유 색상 배정
        const colorMap = (typeof getClubColorMap === 'function') ? getClubColorMap() : {};
        let clubColor = colorMap[clubName];
        if (!clubColor && typeof clubColorFor === 'function') {
            clubColor = clubColorFor(clubName, colorMap, 1.0);
        }
        if (!clubColor) clubColor = '#df8238';

        if (nameEl) {
            nameEl.textContent = clubName;
            nameEl.style.color = clubColor;
            nameEl.title = clubName;
        }

        if (totalEl) {
            totalEl.textContent = `배정 ${SettlementCalculator.formatCurrency(clubBudget)}`;
        }

        // 현재 작성 중인 건은 실시간 반영하지 않고, 정산 완료 버튼 클릭 후 DB에 업데이트되었을 때만 반영 (v1.6.319)
        const settledUsed = Math.max(0, clubUsed || 0);
        const settledRemaining = clubBudget - settledUsed;
        const settledPct = (settledUsed / clubBudget) * 100;
        const boundedPct = Math.min(100, Math.max(0, settledPct));

        // 소진율에 따른 위험 색상 (100% 초과 시 경고 레드, 그 외 클럽 고유 색상)
        const baseColor = settledPct > 100 ? '#ef4444' : clubColor;

        if (barPrevEl) {
            barPrevEl.style.width = `${boundedPct.toFixed(1)}%`;
            barPrevEl.style.backgroundColor = baseColor;
        }
        if (barThisEl) {
            barThisEl.style.width = '0%';
            barThisEl.style.display = 'none';
        }
        if (pctEl) {
            pctEl.textContent = `${settledPct.toFixed(1)}%`;
            if (settledPct < 16) {
                pctEl.style.color = 'var(--text-primary, #1e293b)';
                pctEl.style.textShadow = 'none';
            } else {
                pctEl.style.color = '#ffffff';
                pctEl.style.textShadow = '0 1px 2px rgba(0, 0, 0, 0.6)';
            }
        }

        if (usedEl) {
            usedEl.textContent = SettlementCalculator.formatCurrency(settledUsed);
        }
        if (remainingEl) {
            remainingEl.textContent = SettlementCalculator.formatCurrency(settledRemaining);
            remainingEl.style.color = settledRemaining < 0 ? 'var(--warning-text, #ff6b6b)' : 'var(--color-secondary)';
        }
    },

    // 이메일 보고서 생성·발송 및 파일 공유/다운로드 (js/email-report.js 로 분리됨, v1.7.65)

    // 중복 정산 검증 / 정산 확정 (js/settlement-history.js 로 분리됨, v1.7.64)

    escapeHtml(str) {
        if (str === null || str === undefined) return '';
        return String(str).replace(/&/g, "&amp;")
                  .replace(/</g, "&lt;")
                  .replace(/>/g, "&gt;")
                  .replace(/"/g, "&quot;")
                  .replace(/'/g, "&#039;");
    }
});
