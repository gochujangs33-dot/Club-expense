// ============================================================
// js/init-photo-feedback.js — 행사 사진·영수증 업로드 · 요청사항(피드백) 팝업 (DOMContentLoaded 중 H 구역)
// ============================================================
// v1.7.142: app.js 에서 분리. 실행 순서·코드 본문은 원래와 동일.
//   - 행사 사진 업로드·삭제, 영수증 썸네일, 요청사항 작성 모달, 요청사항 알림 팝업 큐, 관리자 카드 접기/펼치기
//   - 바깥 함수(renderFeedbackList, syncAdminStartActionState)는 ctx 의 getter 로 받는다 (읽는 시점의 값 사용)
//   - 바깥에서 쓰는 변수(seenFeedbackKeys, feedbackPopupQueue, showNextFeedbackPopup)는 반환하여 같은 이름으로 받는다.

window.__initPhotoFeedback = function (ctx) {
    // Event photo upload handler (여러 장 지원)
    const eventPhotoInput = document.getElementById('event-photo-input');
    const eventPhotoStatus = document.getElementById('event-photo-status');

    if (eventPhotoInput) {
        eventPhotoInput.addEventListener('change', async (e) => {
            const files = Array.from(e.target.files);
            if (!files.length) return;
            eventPhotoInput.value = '';
            if (eventPhotoStatus) {
                eventPhotoStatus.textContent = `⌛ 행사 사진 ${files.length}장을 저용량 변환 중입니다...`;
                eventPhotoStatus.style.color = 'var(--text-muted)';
            }
            try {
                const compressed = await Promise.all(files.map(file =>
                    compressImageForStorage(file, MediaStoragePolicy.event)
                ));
                const accepted = [];
                let rejected = 0;
                compressed.forEach(({ dataUrl }) => {
                    const candidate = [...(AppState.eventPhotos || []), ...accepted, dataUrl];
                    if (AppState.isDraftMediaWithinLimit({ eventPhotos: candidate })) {
                        accepted.push(dataUrl);
                    } else {
                        rejected++;
                    }
                });
                if (accepted.length === 0) {
                    throw new Error(`첨부 합계가 ${formatMediaSize(MediaStoragePolicy.maxSettlementBytes)}를 초과합니다. 일부 사진을 삭제한 뒤 다시 시도해 주세요.`);
                }
                AppState.eventPhotos.push(...accepted);
                AppState.render();
                await AppState.save();
                const totalBytes = accepted.reduce((sum, value) => sum + getMediaDataSize(value), 0);
                if (eventPhotoStatus) {
                    eventPhotoStatus.textContent = `✓ ${accepted.length}장 이 기기에 임시 저장 완료 (${formatMediaSize(totalBytes)} · 엑셀·메일 발송 시 포함)${rejected ? ` · ${rejected}장은 용량 초과로 제외` : ''}`;
                    eventPhotoStatus.style.color = 'var(--color-secondary)';
                }
            } catch (err) {
                console.error('행사 사진 저장 실패:', err);
                if (eventPhotoStatus) {
                    eventPhotoStatus.textContent = `⚠ ${err.message || '행사 사진 저장에 실패했습니다.'}`;
                    eventPhotoStatus.style.color = 'var(--warning-text)';
                }
            }
        });
    }

    // 개별 사진 삭제 — preview 컨테이너에 위임 방식으로 등록
    const eventPhotoPreviewEl = document.getElementById('event-photo-preview');
    if (eventPhotoPreviewEl) {
        eventPhotoPreviewEl.addEventListener('click', (e) => {
            const btn = e.target.closest('.del-event-photo-btn');
            if (!btn) return;
            const idx = parseInt(btn.dataset.pidx, 10);
            if (!isNaN(idx)) {
                AppState.eventPhotos.splice(idx, 1);
                AppState.render();
                AppState.save().then(() => {
                    if (!eventPhotoStatus) return;
                    eventPhotoStatus.textContent = '✓ 행사 사진 삭제 내용이 이 기기에 반영됐습니다.';
                    eventPhotoStatus.style.color = 'var(--color-secondary)';
                });
            }
        });
    }

    // 요청사항 알림 팝업 (관리자용)
    const seenFeedbackKeys = new Set();
    const feedbackPopupQueue = [];
    let feedbackPopupShowing = false;

    function showNextFeedbackPopup() {
        if (feedbackPopupShowing || feedbackPopupQueue.length === 0) return;
        const req = feedbackPopupQueue.shift();
        feedbackPopupShowing = true;

        const popupModal = document.getElementById('feedback-popup-modal');
        const popupBody = document.getElementById('feedback-popup-body');
        const dateStr = req.createdAt ? new Date(req.createdAt).toLocaleString('ko-KR') : '-';
        const photoHtml = req.photo
            ? `<img src="${safeImageSrc(req.photo)}" alt="첨부 사진" style="max-width:100%; max-height:240px; border-radius:8px; margin-top:0.5rem; display:block; object-fit:contain;">`
            : '';
        popupBody.innerHTML = `
            <div style="display:flex; justify-content:space-between; align-items:center; gap:0.5rem;">
                <strong style="font-size:0.95rem;">${AppState.escapeHtml(req.userName || '알 수 없음')}${req.clubName ? ` (${AppState.escapeHtml(req.clubName)})` : ''}</strong>
                <span style="font-size:0.75rem; color:var(--text-muted); white-space:nowrap;">${AppState.escapeHtml(dateStr)}</span>
            </div>
            <p style="font-size:0.9rem; margin:0.6rem 0 0; white-space:pre-wrap;">${AppState.escapeHtml(req.message || '')}</p>
            ${photoHtml}
        `;
        popupModal.classList.remove('hidden');

        const confirmBtn = document.getElementById('feedback-popup-confirm-btn');
        confirmBtn.onclick = () => {
            popupModal.classList.add('hidden');
            feedbackPopupShowing = false;
            if (firebaseDb) {
                const requestUpdates = { [`requests/${req.key}/read`]: true };
                AppState.appendAuditUpdate(requestUpdates, {
                    action: 'UPDATE',
                    targetType: '요청사항',
                    targetId: req.key,
                    targetLabel: (req.message || '').slice(0, 80),
                    summary: `요청사항 확인 완료 처리: ${(req.message || '').slice(0, 120)}`,
                    details: { 요청자: req.userName || '', 요청자번호: req.pin ? formatMemberKey(req.pin) : '' }
                });
                firebaseDb.ref().update(requestUpdates).then(() => {
                    ctx.renderFeedbackList();
                });
            }
            const listOpenBtn = document.getElementById('feedback-list-open-btn');
            if (listOpenBtn) listOpenBtn.classList.remove('hidden');
            showNextFeedbackPopup();
        };
    }

    const feedbackListOpenBtn = document.getElementById('feedback-list-open-btn');
    const feedbackListModal = document.getElementById('feedback-list-modal');
    const closeFeedbackListModalBtn = document.getElementById('close-feedback-list-modal');

    if (feedbackListOpenBtn) {
        feedbackListOpenBtn.addEventListener('click', () => {
            ctx.renderFeedbackList();
            feedbackListModal.classList.remove('hidden');
        });
    }
    if (closeFeedbackListModalBtn) {
        closeFeedbackListModalBtn.addEventListener('click', () => {
            feedbackListModal.classList.add('hidden');
        });
    }

    const feedbackDeleteSelectedBtn = document.getElementById('feedback-delete-selected-btn');
    if (feedbackDeleteSelectedBtn) {
        feedbackDeleteSelectedBtn.addEventListener('click', () => {
            const checked = document.querySelectorAll('.feedback-select-checkbox:checked');
            if (checked.length === 0) {
                alert(t('alert.select_items_to_delete'));
                return;
            }
            showConfirmModal(
                `선택한 ${checked.length}건의 요청사항을 삭제하시겠습니까?`,
                () => {
                    const updates = {};
                    checked.forEach(cb => { updates[`requests/${cb.getAttribute('data-key')}`] = null; });
                    AppState.appendAuditUpdate(updates, {
                        action: 'DELETE',
                        targetType: '요청사항',
                        targetLabel: `선택 요청사항 ${checked.length}건`,
                        summary: `선택한 요청사항 ${checked.length}건 일괄 삭제`,
                        details: { 삭제건수: checked.length }
                    });
                    firebaseDb.ref().update(updates).then(() => {
                        ctx.renderFeedbackList();
                    });
                }
            );
        });
    }

    // 요청사항(피드백) 모달
    const feedbackOpenBtn = document.getElementById('feedback-open-btn');
    const feedbackModal = document.getElementById('feedback-modal');
    const closeFeedbackModalBtn = document.getElementById('close-feedback-modal');
    const feedbackMessageInput = document.getElementById('feedback-message-input');
    const feedbackPhotoInput = document.getElementById('feedback-photo-input');
    const feedbackPhotoPreview = document.getElementById('feedback-photo-preview');
    const feedbackPhotoImg = document.getElementById('feedback-photo-img');
    const feedbackPhotoRemoveBtn = document.getElementById('feedback-photo-remove-btn');
    const feedbackSubmitBtn = document.getElementById('feedback-submit-btn');
    const feedbackStatus = document.getElementById('feedback-status');
    let feedbackPhotoData = null;

    if (feedbackOpenBtn) {
        feedbackOpenBtn.addEventListener('click', () => {
            feedbackMessageInput.value = '';
            feedbackPhotoData = null;
            feedbackPhotoPreview.classList.add('hidden');
            feedbackPhotoImg.src = '';
            feedbackPhotoInput.value = '';
            feedbackStatus.textContent = '';
            feedbackModal.classList.remove('hidden');
        });
    }

    if (feedbackModal && closeFeedbackModalBtn) {
        closeFeedbackModalBtn.addEventListener('click', () => {
            feedbackModal.classList.add('hidden');
        });
    }

    if (feedbackPhotoInput) {
        feedbackPhotoInput.addEventListener('change', (e) => {
            const file = e.target.files[0];
            if (file) {
                compressReceiptImage(file, (compressed) => {
                    feedbackPhotoData = compressed;
                    feedbackPhotoImg.src = compressed;
                    feedbackPhotoPreview.classList.remove('hidden');
                }, MediaStoragePolicy.feedback);
            }
        });
    }

    if (feedbackPhotoRemoveBtn) {
        feedbackPhotoRemoveBtn.addEventListener('click', () => {
            feedbackPhotoData = null;
            feedbackPhotoInput.value = '';
            feedbackPhotoPreview.classList.add('hidden');
            feedbackPhotoImg.src = '';
        });
    }

    if (feedbackSubmitBtn) {
        feedbackSubmitBtn.addEventListener('click', () => {
            const message = feedbackMessageInput.value.trim();
            if (!message && !feedbackPhotoData) {
                feedbackStatus.textContent = '메시지나 사진을 입력해주세요.';
                return;
            }
            if (!firebaseDb) {
                feedbackStatus.textContent = '온라인 상태에서만 요청을 보낼 수 있습니다.';
                return;
            }
            feedbackSubmitBtn.disabled = true;
            feedbackStatus.textContent = '전송 중...';

            const requestData = {
                userName: AppState.userName || '알 수 없음',
                pin: AppState.currentPin || '',
                clubName: AppState.clubName || '',
                message: message,
                photo: feedbackPhotoData || null,
                read: false,
                createdAt: Date.now()
            };

            const requestKey = firebaseDb.ref('requests').push().key;
            const requestUpdates = { [`requests/${requestKey}`]: requestData };
            AppState.appendAuditUpdate(requestUpdates, {
                action: 'CREATE',
                targetType: '요청사항',
                targetId: requestKey,
                targetLabel: message.slice(0, 80),
                summary: `요청사항 등록: ${message.slice(0, 120)}`,
                details: { 첨부사진여부: !!feedbackPhotoData, 글자수: message.length }
            });
            // 2. 개발자(jkim47@mmm.com) 이메일 동시 발송 (Gochujangs33@gmail.com 발신)
            const emailSubject = `[3M 정산기 요청/버그] ${requestData.userName} (${requestData.clubName || '미지정'})`;
            const emailBody = [
                `[3M 사내 동아리·클럽 비용 정산기 - 사용자 요청/버그 신고 접수]`,
                ``,
                `• 접수 일시: ${new Date(requestData.createdAt).toLocaleString('ko-KR')}`,
                `• 작성자: ${requestData.userName} (${formatMemberKey(requestData.pin)})`,
                `• 소속 클럽: ${requestData.clubName || '미지정'}`,
                ``,
                `[요청 내용]`,
                message,
                ``,
                requestData.photo ? `(※ 첨부 이미지가 포함되어 있습니다. 관리자 대시보드 요청 목록에서 확인하실 수 있습니다.)` : `(첨부 이미지 없음)`,
                ``,
                `--------------------------------------------------`,
                `이 메일은 3M 클럽 비용 정산기에서 Gochujangs33@gmail.com 계정을 통해 개발자(jkim47@mmm.com)에게 자동 전달되었습니다.`
            ].join('\n');

            Promise.allSettled([
                firebaseDb.ref().update(requestUpdates),
                AppState.sendReportEmail('jkim47@mmm.com', 'Gochujangs33@gmail.com', emailSubject, emailBody)
            ]).then((results) => {
                const fbResult = results[0];
                if (fbResult.status === 'fulfilled') {
                    feedbackStatus.textContent = '요청이 관리자 팝업 및 개발자 메일로 전송되었습니다!';
                    setTimeout(() => {
                        feedbackModal.classList.add('hidden');
                        feedbackSubmitBtn.disabled = false;
                    }, 1200);
                } else {
                    console.error('요청 전송 실패:', fbResult.reason);
                    feedbackStatus.textContent = '전송에 실패했습니다. 다시 시도해주세요.';
                    feedbackSubmitBtn.disabled = false;
                }
            });
        });
    }

    // Total self-pay manual adjustment handler
    const selfPayInput = document.getElementById('result-total-self-pay-input');

    // 총 자부담 직접 수정 시 허용 범위 계산 (v1.7.159)
    // - 아래 한도: 구간표 최소 자부담(totalSelfPay)과 "클럽 잔여 예산을 넘는 지원금은 자부담" 중 큰 값
    // - 위 한도: 총 소요 비용 (자부담이 총비용보다 크면 지원금이 음수가 됨)
    // 잔여 예산은 getClubBudget()/getClubUsedBudget() 기준 — 정산 날짜 연도, 이력 수정 중이면 이 이력 자신의 몫 제외
    function getSelfPayLimits(calcResult) {
        const minSelfPay = Math.round(calcResult.totalSelfPay);
        const totalCost = Math.round(calcResult.totalCost);
        const clubBudget = AppState.getClubBudget ? AppState.getClubBudget() : 0;
        let remaining = null;
        let budgetFloor = 0;
        if (clubBudget > 0) {
            remaining = clubBudget - (AppState.getClubUsedBudget ? AppState.getClubUsedBudget() : 0);
            budgetFloor = Math.max(0, totalCost - Math.max(0, remaining));
        }
        return { minSelfPay, totalCost, remaining, budgetFloor, lower: Math.min(totalCost, Math.max(minSelfPay, budgetFloor)) };
    }

    function applySelfPayChange() {
        const typed = parseAmount(selfPayInput.value);
        const newValue = Number.isFinite(typed) ? Math.max(0, Math.round(typed)) : 0;
        // 값이 그대로면(포커스만 이동, blur·change 이중 호출) 아무것도 바꾸지 않는다
        if (newValue === Math.round(AppState.lastCalculatedSelfPay || 0)) return;

        // 차액은 항상 "자동 계산된 최소 자부담(totalSelfPay)" 대비로 계산 (CALCULATION_SPEC.md L25 규칙과 동일)
        const calcResult = SettlementCalculator.calculate(
            AppState.memberCount,
            AppState.expenseItems,
            AppState.previousPrizeTotal,
            AppState.rules
        );
        const { minSelfPay, totalCost, remaining, budgetFloor, lower } = getSelfPayLimits(calcResult);
        const finalValue = Math.min(totalCost, Math.max(newValue, lower));
        const fmt = v => SettlementCalculator.formatCurrency(v);

        // 적용 — 화면 갱신은 render() 한 경로로 (인당 자부담·총 자부담 비율·구간 판정·잔여 예산·버튼 상태 모두 같은 값 사용)
        AppState.lastCalculatedSelfPay = finalValue;
        AppState.selfPayManuallyOverridden = true;
        AppState.render();

        if (finalValue !== newValue) {
            // 입력값을 조정한 경우: 실제 적용한 금액과 이유를 그대로 안내 (팝업 문구 = 실제 적용값)
            const reasons = [];
            if (newValue > totalCost) {
                reasons.push(`• 총 소요 비용(${fmt(totalCost)})보다 많이 부담할 수 없습니다.`);
            }
            if (newValue < minSelfPay) {
                reasons.push(`• 정산 구간 기준 최소 총 자부담은 ${fmt(minSelfPay)}입니다. (입력값보다 ${fmt(minSelfPay - newValue)} 많음)`);
            }
            if (remaining !== null && newValue < budgetFloor && budgetFloor >= minSelfPay) {
                const requestedSupport = totalCost - newValue;
                reasons.push(
                    `• 클럽 잔여 예산은 ${fmt(Math.max(0, remaining))}입니다. 회사 지원금 ${fmt(requestedSupport)} 중 ` +
                    `잔여 예산을 넘는 ${fmt(requestedSupport - Math.max(0, remaining))}은 자부담으로 정산됩니다.`
                );
            }
            const msg =
                `입력한 총 자부담 ${fmt(newValue)}을 그대로 적용할 수 없어 ${fmt(finalValue)}으로 조정했습니다.\n\n` +
                reasons.join('\n') +
                `\n\n적용된 총 자부담: ${fmt(finalValue)}\n회사 지원금: ${fmt(totalCost - finalValue)}`;
            if (typeof showAlertModal === 'function') showAlertModal(msg, '총 자부담 금액 조정', '⚠️');
            else alert(msg);
            return;
        }

        const diff = finalValue - minSelfPay;
        const absDiff = Math.abs(diff).toLocaleString();
        const minFmt = minSelfPay.toLocaleString();
        const popupMsg = diff > 0
            ? `원래 총 자부담: ${minFmt}원 + ${absDiff}원 초과\n정산에 문제 없음`
            : `총 자부담: ${minFmt}원 (자동 계산값과 동일)\n정산에 문제 없음`;
        showDiffPopup(popupMsg, diff);
    }

    if (selfPayInput) {
        selfPayInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                selfPayInput.blur();
            }
        });
        selfPayInput.addEventListener('blur', () => {
            applySelfPayChange();
        });
        selfPayInput.addEventListener('change', () => {
            applySelfPayChange();
        });
    }

    // Close diff popup on touch/click anywhere
    document.addEventListener('pointerdown', () => {
        const popup = document.getElementById('diff-popup');
        if (popup && !popup.classList.contains('hidden')) {
            popup.classList.add('hidden');
        }
    });

    // 관리자 대시보드 카드 접기/펼치기 (설정은 localStorage에 저장되어 유지됨)
    document.querySelectorAll('.card-collapse-btn').forEach(btn => {
        const cardId = btn.getAttribute('data-card');
        const card = document.getElementById(cardId);
        if (!card) return;
        const storageKey = `card_collapsed_${cardId}`;
        if (localStorage.getItem(storageKey) === '1') {
            card.classList.add('collapsed');
        }
        btn.addEventListener('click', () => {
            const collapsed = card.classList.toggle('collapsed');
            localStorage.setItem(storageKey, collapsed ? '1' : '0');
            ctx.syncAdminStartActionState(cardId);
        });
    });
    return { seenFeedbackKeys, feedbackPopupQueue, showNextFeedbackPopup };
};
