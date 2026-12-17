// ============================================================
// js/init-settlement-actions.js — 정산 확정 · 엑셀 · 이메일 보고서 액션 (DOMContentLoaded 중 G 구역)
// ============================================================
// v1.7.121: app.js 에서 분리 (공유 변수 0개 구역). 실행 순서·코드 본문은 원래와 동일.
//   - 이메일 보고서 모달, 엑셀 다운로드, 정산 확정 버튼, 엑셀 저장 후 초기화 확인, 공유 버튼

// 지난 연도 조회 전용 가드 (v1.7.160) — 막았으면 안내 후 true 반환
// 비용 항목 추가·정산 완료·정산 확정에서 공통 사용
window.__blockIfPastYearSettlement = function () {
    const queryYear = AppState.getActiveQueryYear ? AppState.getActiveQueryYear() : new Date().getFullYear();
    const settleYear = ClubYearLedger.settlementYear();
    let msg = '';
    if (ClubYearLedger.isPastYear(queryYear)) {
        msg = `${queryYear}년 자료는 조회 전용입니다.\n새 정산·수정은 상단 조회 연도를 ${new Date().getFullYear()}년으로 바꾼 뒤 진행해 주세요.`;
    } else if (ClubYearLedger.isPastYear(settleYear)) {
        msg = `지난 연도(${settleYear}년) 날짜로는 정산할 수 없습니다.\n정산 날짜를 올해 날짜로 선택해 주세요.`;
    }
    if (!msg) return false;
    if (typeof showAlertModal === 'function') showAlertModal(msg, '조회 전용', '🔒');
    else alert(msg);
    return true;
};

window.__initSettlementActions = function () {
    // Email modal actions
    const emailReportModal = document.getElementById('email-report-modal');
    const sendEmailBtn = document.getElementById('send-email-btn');
    const closeEmailModal = document.getElementById('close-email-modal');
    const downloadExcelBtn = document.getElementById('download-excel-btn');
    const triggerMailtoBtn = document.getElementById('trigger-mailto-btn');

    // 정산 직전 생성한 원본 엑셀은 첨부 성공 확인 전까지 이 탭에서만 회수 가능하게 한다.
    function keepAttachment(file,recipient,report,sender) {
        const panel=document.createElement('div');
        panel.className='mail-recovery';
        const message=document.createElement('p');
        message.textContent='정산은 저장됐지만 엑셀 첨부 발송이 확인되지 않았습니다. 새로고침하기 전에 파일을 받거나 다시 보내세요.';
        const link=document.createElement('a');
        link.download=file.name;link.href=URL.createObjectURL(file);link.textContent='정산서 엑셀 받기';
        const retry=document.createElement('button');
        retry.type='button';retry.className='btn-secondary';retry.textContent='첨부 재발송';
        const clear=()=>{ URL.revokeObjectURL(link.href);panel.remove() };
        retry.onclick=async()=>{
            if(recipient!==firebaseAuth.currentUser?.email||retry.disabled)return;
            retry.disabled=true;
            try{
                const sent=await AppState.sendReportEmail(recipient,sender,report.subject,report.body,{excelFile:file,reportFiles:[file]});
                if(sent?.success&&sent.method==='apps_script'){clear();showAlertModal('첨부 발송이 완료되었습니다.')}
                else message.textContent='첨부 발송 확인에 실패했습니다. 엑셀을 직접 받아 보관해 주세요.';
            } catch(e){window.reportSaveFailure?.('첨부 재발송',e)}
            finally{retry.disabled=false}
        };
        const dismiss=document.createElement('button');
        dismiss.type='button';dismiss.className='btn-secondary';dismiss.textContent='닫기';
        dismiss.onclick=()=>{if(confirm('파일 보관이 끝났나요? 닫으면 이 탭의 임시 첨부가 삭제됩니다.'))clear()};
        panel.append(message,link,retry,dismiss);
        const anchor=AppState.editingHistoryId || document.getElementById('tab-history').classList.contains('hidden')
            ? sendEmailBtn : document.getElementById('history-container');
        anchor.before(panel);
    }

    if (sendEmailBtn) {
        sendEmailBtn.addEventListener('click', async () => {
            if (AppState.expenseItems.length === 0) {
                alert('정산할 비용 항목을 하나 이상 등록해주세요.');
                return;
            }
            // 지난 연도는 조회 전용 — 조회 연도·정산 날짜 중 하나라도 지난 연도면 진행 차단 (v1.7.160)
            if (window.__blockIfPastYearSettlement?.()) return;
            // 구간 기준 최소 자부담 미달(승인 예외 제외)이면 진행 차단 — 버튼 비활성화의 이중 안전장치 (v1.7.155)
            if (AppState._selfPayStandardBlocked) {
                showSelfPayShortfallAlert(AppState._selfPayShortfallStd, false);
                return;
            }

            // 회사 이메일 주소 확인
            const recipientEmail = String(firebaseAuth?.currentUser?.email || '').trim();
            if (!firebaseAuth?.currentUser?.emailVerified || !AppState.isCompanyRecipient(recipientEmail)) {
                alert('인증된 회사 이메일로 로그인한 뒤 다시 진행해 주세요.');
                return;
            }
            AppState.reportEmail = recipientEmail;

            const senderEmail = 'Gochujangs33@gmail.com';
            const willSaveExcel = AppState.saveExcelToDevice !== false;
            const isEditMode = Boolean(AppState.editingHistoryId);

            // 확인 팝업 첫 줄: 파일 저장(디바이스 저장 체크 시)·이메일 발송(수신 메일 등록 시) 항목을 조건에 따라 붙인다
            // (이메일 주소는 위에서 이미 확인·등록되어야 이 지점에 도달함)
            const doneWord = isEditMode ? '수정 완료' : '정산 완료';
            const actionParts = [doneWord];
            if (willSaveExcel) actionParts.push('파일 저장');
            if (recipientEmail) actionParts.push('이메일 발송');
            const confirmMsg = `${actionParts.join(' 및 ')} 하겠습니다.\n\n` +
                `정산 대상　${ClubRegions.names[ClubRegions.active]} · ${AppState.clubName}\n` +
                `수신 메일 : ${recipientEmail}\n` +
                `디바이스 저장 : ${willSaveExcel ? '활성화' : '비활성화'}\n\n` +
                `📷 행사 사진 및 영수증 사진은 엑셀 파일에 첨부되어 이메일로 발송되며, DB 서버에는 저장되지 않습니다.\n\n` +
                (isEditMode
                    ? `수정 완료 확인 시 수정된 정산 내역 저장 및 메일이 재발송되며 현재 화면이 초기화됩니다.`
                    : `정산 완료 확인 시 현재 화면이 초기화됩니다.`);

            // ── 관리자 DB 중복 정산 사전 검증 (이메일 발송/엑셀 다운로드 전 원천 차단) ──
            const duplicate = await AppState.checkDuplicateSettlement();
            if (duplicate) {
                AppState.showDuplicateSettlementAlert(duplicate);
                return;
            }

            showConfirmModal(
                confirmMsg,
                async () => {
                    let excelDownloaded = false;
                    sendEmailBtn.disabled = true;
                    sendEmailBtn.innerHTML = `<span class='btn-icon'>⏳</span> ${isEditMode ? '수정 처리 중...' : '정산 처리 중...'}`;

                    try {
                        // 순서 (v1.7.159): ① 엑셀 저장 → ② 정산 이력 저장 → ③ 이메일 발송
                        // 이력 저장에 실패하면 메일을 보내지 않는다 (회사에 보고됐는데 이력은 없는 상황 방지).
                        // 이력 저장 후에는 화면이 초기화되므로 메일 본문·첨부를 먼저 만들어 둔다.
                        sendEmailBtn.innerHTML = `<span class='btn-icon'>⏳</span> 보고서 준비 중...`;
                        const report = AppState.generateEmailReport();
                        const preparedMail = await AppState.prepareReportAttachments();

                        // 1. 디바이스 저장 옵션 체크 시 엑셀 다운로드 실행 (수정 모드에서는 여기서 이력/세션 초기화를 건너뜀)
                        if (willSaveExcel) {
                            sendEmailBtn.innerHTML = `<span class='btn-icon'>⏳</span> 엑셀 파일 저장 중...`;
                            await AppState.downloadExcelOnly(isEditMode);
                            excelDownloaded = true;
                        }

                        const todayStr = new Date().toLocaleDateString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric' });
                        if (isEditMode) {
                            // 2-A. 수정 모드: 이력 업데이트 후 수정 모드 해제 및 세션 초기화
                            sendEmailBtn.innerHTML = '<span class="btn-icon">⏳</span> 수정 저장 중...';
                            const _sdi = document.getElementById('settlement-date-input');
                            const settlementDate = (_sdi && _sdi.value)
                                ? _sdi.value : (AppState._editingHistoryOriginal?.settlementDate || formatLocalDateYMD());
                            const result = SettlementCalculator.calculate(
                                AppState.memberCount, AppState.expenseItems, AppState.previousPrizeTotal, AppState.rules
                            );
                            const finalTotalSelfPay = AppState.selfPayManuallyOverridden
                                ? AppState.lastCalculatedSelfPay : Math.round(result.itemSelfPay);
                            const updatedFields = {
                                memberCount: AppState.memberCount,
                                nonMemberCount: AppState.nonMemberCount || 0,
                                eventNote: AppState.eventNote || '',
                                totalCost: result.totalCost,
                                prizeCost: result.prizeCost,
                                finalSupportAmount: result.totalCost - finalTotalSelfPay,
                                totalSelfPay: finalTotalSelfPay,
                                perPersonSelfPay: AppState.memberCount > 0
                                    ? Math.round(finalTotalSelfPay / AppState.memberCount)
                                    : result.perPersonSelfPay,
                                selfPayRatio: result.totalCost > 0 ? finalTotalSelfPay / result.totalCost : 0,
                                expenseItems: JSON.parse(JSON.stringify(AppState.expenseItems)),
                                attendees: JSON.parse(JSON.stringify(AppState.attendees)),
                                eventPhotos: JSON.parse(JSON.stringify(AppState.eventPhotos || [])),
                                clubName: AppState.clubName,
                                clubId: AppState.clubId || '',
                                settlementDate,
                            };
                            await AppState.updateHistoryEntry(AppState.editingHistoryId, updatedFields);
                            AppState.cancelEditMode();
                            resetSettlementSession();
                        } else {
                            // 2-B. 신규 정산 확정 (Firebase 이력 저장, 누적 카운트 반영, 세션 초기화)
                            // 그 사이 다른 사람이 같은 클럽·같은 날짜를 먼저 저장했다면 여기서 "같은 날짜에 정산이력이 있습니다." 안내 후 중단
                            sendEmailBtn.innerHTML = '<span class="btn-icon">⏳</span> 정산 저장 중...';
                            const completed = await runFinalizeSettlement(true);
                            if (!completed) return;
                        }

                        // 3. 이메일 보고서 발송 (수정 모드일 때는 수정된 내역으로 재발송) — 저장 전에 만든 본문·첨부 사용
                        sendEmailBtn.innerHTML = `<span class='btn-icon'>⏳</span> ${isEditMode ? '수정 메일 재발송 중...' : '이메일 발송 중...'}`;
                        let emailResult = null;
                        try {
                            emailResult = await AppState.sendReportEmail(recipientEmail, senderEmail, report.subject, report.body, preparedMail);
                            if (!emailResult?.success || emailResult.method !== 'apps_script') {
                                keepAttachment(preparedMail.excelFile,recipientEmail,report,senderEmail);
                                showAlertModal('정산 저장 완료. 사진이 포함된 첨부 메일은 발송 확인이 필요합니다. 화면의 첨부 재발송 안내에서 파일을 확인하세요.');
                                return;
                            }
                        } catch (mailErr) {
                            keepAttachment(preparedMail.excelFile,recipientEmail,report,senderEmail);
                            window.reportSaveFailure?.('정산 보고 이메일 발송', mailErr, { notify: false });
                            sendEmailBtn.innerHTML = `<span class='btn-icon'>✓</span> ${t('state.saved')}`;
                            alert(
                                `✅ ${isEditMode ? '정산 수정 내용' : '정산 내역'}은 정상적으로 저장되었습니다.\n` +
                                `❌ 다만 이메일 발송에 실패했습니다: ${mailErr.message || mailErr}\n\n` +
                                `사진이 포함된 엑셀 파일을 다운로드하거나 다시 발송하세요.`
                            );
                            return;
                        }

                        sendEmailBtn.innerHTML = `<span class='btn-icon'>✓</span> ${t('state.saved')}`;

                        const attachNotice = (emailResult && emailResult.method === 'apps_script')
                            ? `📎 메일 첨부: 정산서 엑셀 파일(${emailResult.fileName || '정산서.xlsx'}) 동봉 완료\n`
                            : '';
                        const saveNotice = willSaveExcel
                            ? `📂 ${todayStr} 정산 엑셀 파일이 디바이스(다운로드 폴더)에 저장되었습니다.\n`
                            : `📂 설정에 따라 디바이스 엑셀 저장은 건너뛰었습니다.\n`;

                        alert(
                            `✅ ${todayStr} ${isEditMode ? '정산 수정이' : '정산이'} 정상적으로 완료되었습니다!\n\n` +
                            `📧 ${isEditMode ? '수정 메일 재발송' : '이메일 발송'}: [${recipientEmail}]\n` +
                            attachNotice +
                            saveNotice +
                            `✅ 현재 입력 항목이 초기화되었습니다.\n` +
                            `📋 이번 정산 내역은 [정산 이력] 탭에서 언제든 확인하실 수 있습니다.`
                        );
                    } catch (err) {
                        console.error('정산 처리 실패:', err);
                        sendEmailBtn.innerHTML = `<span class='btn-icon'>❌</span> ${t('state.save_failed')}`;
                        if (excelDownloaded) alert('엑셀은 내려받았지만 정산 처리를 마치지 못했습니다. ' + (err.message || t('alert.save_error_network')));
                        else alert('정산 처리 중 오류가 발생했습니다: ' + (err.message || err));
                    } finally {
                        setTimeout(() => {
                            sendEmailBtn.innerHTML = AppState.editingHistoryId
                                ? `<span class='btn-icon'>✅</span> 수정 완료`
                                : `<span class='btn-icon'>💾</span> 정산 완료`;
                            sendEmailBtn.disabled = !AppState.hasSelectedClub();
                        }, 2000);
                    }
                },
                '확인',
                isEditMode ? '정산 수정 완료 확인' : '정산 완료 확인',
                isEditMode ? '✅' : '💾'
            );
        });
    }

    if (closeEmailModal && emailReportModal) {
        closeEmailModal.addEventListener('click', () => {
            emailReportModal.classList.add('hidden');
        });
        emailReportModal.addEventListener('click', (e) => {
            if (e.target === emailReportModal) {
                emailReportModal.classList.add('hidden');
            }
        });
    }

    async function runFinalizeSettlement(skipConfirm = false) {
        const completed = await AppState.finalizeSettlement(skipConfirm);
        if (!completed) return false;
        if (emailReportModal) emailReportModal.classList.add('hidden');
        // Reset form UI state (영수증 썸네일·임시 이미지·입력란 일괄 초기화)
        AppState.cancelEdit();
        if (typeof AppState.cancelEditAttendee === 'function') AppState.cancelEditAttendee();
        document.getElementById('prev-prize-input').value = formatAmount(AppState.previousPrizeTotal);
        // Switch to history tab
        document.querySelectorAll('.tab-nav .tab-btn').forEach(b => b.classList.remove('active'));
        document.querySelectorAll('.tab-pane').forEach(p => p.classList.add('hidden'));
        const histTab = document.querySelector('[data-tab="tab-history"]');
        if (histTab) { histTab.classList.add('active'); document.getElementById('tab-history').classList.remove('hidden'); }
        return true;
    }

    const finalizeBtn = document.getElementById('finalize-settlement-btn');
    if (finalizeBtn) {
        finalizeBtn.addEventListener('click', async () => {
            if (window.__blockIfPastYearSettlement?.()) return;
            if (AppState._selfPayStandardBlocked) {
                showSelfPayShortfallAlert(AppState._selfPayShortfallStd, false);
                return;
            }
            const originalText = finalizeBtn.innerHTML;
            let completed = false;
            finalizeBtn.disabled = true;
            try {
                completed = await runFinalizeSettlement(false);
                if (completed) finalizeBtn.innerHTML = `<span class='btn-icon'>✓</span> ${t('state.saved')}`;
            } catch (err) {
                console.error(err);
                finalizeBtn.innerHTML = `<span class='btn-icon'>❌</span> ${t('state.save_failed')}`;
                alert(t('alert.save_error_network'));
            } finally {
                const restoreButton = () => {
                    finalizeBtn.innerHTML = originalText;
                    finalizeBtn.disabled = false;
                };
                if (completed) setTimeout(restoreButton, 2000);
                else restoreButton();
            }
        });
    }


    if (downloadExcelBtn) {
        downloadExcelBtn.addEventListener('click', async () => {
            const originalText = downloadExcelBtn.innerHTML;
            downloadExcelBtn.innerHTML = `<span class='btn-icon'>⏳</span> ${t('state.generating')}`;
            downloadExcelBtn.disabled = true;
            try {
                await AppState.downloadExcelOnly();
                downloadExcelBtn.innerHTML = `<span class='btn-icon'>✓</span> ${t('state.downloading')}`;
                const excelSavedModal = document.getElementById('excel-saved-modal');
                if (excelSavedModal) excelSavedModal.classList.remove('hidden');
            } catch (err) {
                console.error(err);
                downloadExcelBtn.innerHTML = `<span class='btn-icon'>❌</span> ${t('state.download_failed')}`;
            } finally {
                setTimeout(() => {
                    downloadExcelBtn.innerHTML = originalText;
                    downloadExcelBtn.disabled = false;
                }, 2000);
            }
        });
    }

    // 엑셀 저장 완료 후 화면 초기화 여부 확인 모달
    const excelSavedModal = document.getElementById('excel-saved-modal');
    const excelSavedResetBtn = document.getElementById('excel-saved-reset-btn');
    const excelSavedKeepBtn = document.getElementById('excel-saved-keep-btn');
    if (excelSavedResetBtn) {
        excelSavedResetBtn.addEventListener('click', async () => {
            excelSavedResetBtn.disabled = true;
            try {
                const completed = await runFinalizeSettlement(true);
                if (completed) excelSavedModal.classList.add('hidden');
            } catch (err) {
                console.error(err);
                alert(t('alert.save_error_network'));
            } finally {
                excelSavedResetBtn.disabled = false;
            }
        });
    }
    if (excelSavedKeepBtn) {
        excelSavedKeepBtn.addEventListener('click', () => {
            excelSavedModal.classList.add('hidden');
        });
    }

    const shareReportBtn = document.getElementById('share-report-btn');
    if (shareReportBtn) {
        shareReportBtn.addEventListener('click', () => {
            AppState.shareSettlementReport();
        });
    }

    if (triggerMailtoBtn) {
        triggerMailtoBtn.addEventListener('click', async () => {
            const receiver = document.getElementById('email-to-field').value;
            const subject = document.getElementById('email-subject-field').value;
            const body = document.getElementById('email-body-field').value;
            const mailtoUrl = `mailto:${encodeURIComponent(receiver)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

            if (window.AndroidShare && typeof window.AndroidShare.shareFiles === 'function') {
                AppState.shareSettlementReport(receiver, subject, body);
                return;
            }

            // 웹: navigator.share로 파일 첨부를 시도하고, 안 되면 파일 다운로드 후 mailto로 본문만 전달
            if (navigator.canShare) {
                try {
                    const files = await AppState.collectReportFiles();
                    if (files.length > 0 && navigator.canShare({ title: subject, text: body, files })) {
                        await navigator.share({ title: subject, text: body, files });
                        return;
                    }
                } catch (err) {
                    if (err.name === 'AbortError') return;
                    console.error(err);
                }
            }

            await AppState.downloadReportFiles();
            window.location.href = mailtoUrl;
        });
    }
};
