// ============================================================
// js/init-settings.js — 설정 패널 · Google Apps Script 웹훅 (DOMContentLoaded 중 E 구역)
// ============================================================
// v1.7.119: app.js 에서 분리. 실행 순서·코드 본문은 원래와 동일.
//   - 설정 패널 열기/저장, 관리자 첨부 메일 웹훅 URL 저장·스크립트 복사·연동 테스트

window.__initSettings = function () {
    // Toggle settings panel handler
    document.getElementById('toggle-settings-btn').addEventListener('click', () => {
        const panel = document.getElementById('settings-panel');
        panel.classList.toggle('hidden');
        if (!panel.classList.contains('hidden')) {
            const emailEl = document.getElementById('setting-report-email');
            const checkEl = document.getElementById('setting-save-device-check');
            if (emailEl) emailEl.value = AppState.reportEmail || '';
            if (checkEl) checkEl.checked = AppState.saveExcelToDevice !== false;
        }
    });

    // Save settings handler
    document.getElementById('save-settings-btn').addEventListener('click', () => {
        const emailEl = document.getElementById('setting-report-email');
        const checkEl = document.getElementById('setting-save-device-check');
        if (emailEl) {
            // 수신 메일은 회사 메일(@mmm.com)만 저장 (v1.7.185)
            const nextEmail = emailEl.value.trim();
            if (nextEmail && !AppState.isCompanyRecipient(nextEmail)) {
                alert('수신 메일은 회사 메일(@mmm.com)만 사용할 수 있습니다.');
                emailEl.focus();
                return;
            }
            AppState.reportEmail = nextEmail;
            if (AppState.isLoggedIn && AppState.firebaseDb && AppState.currentPin) {
                AppState.firebaseDb.ref(`users/${AppState.currentPin}/email`).set(AppState.reportEmail).catch(err => window.reportSaveFailure?.('회원 이메일', err));
            }
        }
        if (checkEl) AppState.saveExcelToDevice = checkEl.checked;
        AppState.save();
        AppState.render();
        alert('정산 및 발송 설정이 저장되었습니다.');

        // Hide panel after saving
        document.getElementById('settings-panel').classList.add('hidden');
    });

    // Admin: 연도별 정산 구간·비율 설정 UI는 js/rules-manager.js 로 분리됨 (v1.7.70)
    const {
        setAdminRulesFormValues
    } = window.__installRulesUI({
        getSelectedQueryYear: () => _selectedQueryYear
    });

    // Admin: Google Apps Script 첨부 메일 웹훅 설정
    const emailWebhookInput = document.getElementById('admin-email-webhook-input');
    const saveEmailWebhookBtn = document.getElementById('save-email-webhook-btn');
    const emailWebhookStatus = document.getElementById('admin-email-webhook-status');
    const copyGasScriptBtn = document.getElementById('copy-gas-script-btn');
    const testEmailWebhookBtn = document.getElementById('test-email-webhook-btn');
    if (emailWebhookInput && AppState.emailWebhookUrl) {
        emailWebhookInput.value = AppState.emailWebhookUrl;
    }
    if (saveEmailWebhookBtn && emailWebhookInput) {
        saveEmailWebhookBtn.addEventListener('click', async () => {
            const url = emailWebhookInput.value.trim();
            if (url && !/^https:\/\/script\.google\.com\/macros\//i.test(url)) {
                alert('올바른 Google Apps Script 웹 앱 URL(https://script.google.com/macros/...)을 입력해 주세요.');
                return;
            }
            const ok = await AppState.saveEmailWebhookUrl(url);
            if (ok && emailWebhookStatus) {
                emailWebhookStatus.style.display = 'block';
                setTimeout(() => { emailWebhookStatus.style.display = 'none'; }, 2500);
            } else if (!ok) {
                alert('웹 앱 URL 저장에 실패했습니다. 네트워크 연결을 확인해 주세요.');
            }
        });
    }
    if (copyGasScriptBtn) {
        copyGasScriptBtn.addEventListener('click', async () => {
            try {
                const res = await fetch('./google_apps_script_email.gs?_=' + Date.now());
                const code = await res.text();
                await navigator.clipboard.writeText(code);
                alert('Google Apps Script 코드가 클립보드에 복사되었습니다.\nscript.google.com 새 프로젝트에 붙여넣고 웹 앱으로 배포해 주세요.');
            } catch (err) {
                alert('코드 복사에 실패했습니다. 저장소의 google_apps_script_email.gs 파일을 확인해 주세요.');
            }
        });
    }
    if (testEmailWebhookBtn && emailWebhookInput) {
        testEmailWebhookBtn.addEventListener('click', async () => {
            const url = emailWebhookInput.value.trim() || AppState.emailWebhookUrl;
            if (!url || !/^https:\/\/script\.google\.com\/macros\//i.test(url)) {
                alert('먼저 올바른 Google Apps Script 웹 앱 URL을 입력해 주세요.');
                return;
            }
            const testTo = (AppState.reportEmail || '').trim() || prompt('테스트 메일을 받을 이메일 주소를 입력해 주세요:', '');
            if (!testTo || !testTo.trim()) return;
            testEmailWebhookBtn.disabled = true;
            const prevText = testEmailWebhookBtn.textContent;
            testEmailWebhookBtn.textContent = '⏳ 발송 중...';
            try {
                AppState.emailWebhookUrl = url;
                const res = await fetch(url, {
                    method: 'POST',
                    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                    body: JSON.stringify({
                        to: testTo.trim(),
                        subject: '[3M 클럽 비용 정산기] 첨부 메일 연동 테스트',
                        body: 'Google Apps Script 첨부 메일 연동이 정상적으로 완료되었습니다.',
                        senderName: '3M 클럽 비용 정산기',
                        attachments: []
                    })
                });
                const data = await res.json().catch(() => ({}));
                if (res.ok && data.success) {
                    alert(`✅ 테스트 메일이 [${testTo.trim()}]로 발송되었습니다!`);
                } else {
                    alert('❌ 연동 테스트 실패: ' + (data.error || `HTTP ${res.status}`));
                }
            } catch (err) {
                alert('❌ 연동 테스트 중 오류가 발생했습니다: ' + (err.message || err));
            } finally {
                testEmailWebhookBtn.disabled = false;
                testEmailWebhookBtn.textContent = prevText;
            }
        });
    }
    return { setAdminRulesFormValues };
};
