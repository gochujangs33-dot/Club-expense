// js/new-auth.js — 이메일·비밀번호 로그인 / 기존 회원 계정 전환(3단계 팝업) / 신규 회원 / 비밀번호 초기화 (보안 강화 1단계)
// 기본값 OFF: 전환 시점(1월)에 NEW_AUTH_ENABLED 를 true 로 바꿔 배포한다. OFF 동안에는 기존 PIN 로그인만 동작한다.
// 계정 생성 후 기존 기록 연결(window.__legacyMigrate)과 신규 회원 승인 요청(window.__registerNewMember)은 서버 쪽 처리가 준비되어야 동작한다.
(function () {
    const NEW_AUTH_ENABLED = false;
    if (!NEW_AUTH_ENABLED) return;
    // 새 로그인이 켜진 경우에만 PIN 기한 차단·미전환 계정 정리가 동작하도록 알림 (js/legacy-cleanup.js)
    window.__newAuthEnabled = true;

    const $ = id => document.getElementById(id);
    const SAVED_EMAIL_KEY = 'club_saved_login_email';
    const EMAIL_DOMAIN = '@mmm.com'; // 회사 이메일 도메인 (확정 필요)
    const CONSENT = { version: 'v1' };

    // 비밀번호 규칙: 8자 이상, 영문 소문자 1자 이상 (필수), 숫자·특수문자는 선택, 공백 불가
    function checkPassword(pw) {
        return {
            length: pw.length >= 8,
            letter: /[a-z]/.test(pw),
            digit: /\d/.test(pw),
            special: /[^A-Za-z0-9\s]/.test(pw),
            noSpace: !/\s/.test(pw)
        };
    }
    function isPasswordValid(pw) {
        const c = checkPassword(pw);
        return c.length && c.letter && c.noSpace;
    }
    function renderRules(pwEl, listEl) {
        const c = checkPassword(pwEl.value);
        const items = [
            [c.length, '8자 이상'], [c.letter, '영문 소문자 포함'],
            [c.digit, '숫자 (선택)'], [c.special, '특수문자 (선택)'], [c.noSpace, '공백 없음']
        ];
        listEl.innerHTML = items.map(([ok, label]) => `<li class="${ok ? 'ok' : ''}">${ok ? '✔' : '•'} ${label}</li>`).join('');
    }
    function renderMatch(pwEl, pw2El, msgEl) {
        msgEl.className = 'nat-match';
        if (!pw2El.value) { msgEl.textContent = ''; return false; }
        const same = pwEl.value === pw2El.value;
        msgEl.textContent = same ? '✔ 동일합니다' : '✖ 일치하지 않습니다';
        msgEl.classList.add(same ? 'ok' : 'bad');
        return same;
    }
    function showError(el, msg) {
        el.textContent = msg || '';
    }
    // 입력은 아이디(앞부분)만 받고, 뒤에 @mmm.com을 붙인다. '@'를 직접 쓰면 빈 값으로 처리해 안내한다.
    function toFullEmail(prefix) {
        const v = String(prefix || '').trim().toLowerCase();
        if (!/^[a-z0-9._-]+$/.test(v)) return '';
        return v + EMAIL_DOMAIN;
    }
    function isCompanyEmail(email) {
        return email.toLowerCase().endsWith(EMAIL_DOMAIN);
    }
    function showModalView(name) {
        document.querySelectorAll('#new-auth-modal .auth-view').forEach(v => v.classList.toggle('hidden', v.dataset.view !== name));
        document.querySelectorAll('#new-auth-modal .auth-error').forEach(e => showError(e, ''));
    }

    // ── 로그인 ─────────────────────────────────────────────
    function initLogin() {
        const saved = localStorage.getItem(SAVED_EMAIL_KEY);
        if (saved) {
            $('na-login-email').value = saved;
            $('na-login-save').checked = true;
        }
        $('na-login-submit').addEventListener('click', async () => {
            const email = toFullEmail($('na-login-email').value);
            const pw = $('na-login-password').value;
            const err = $('na-login-error');
            if (!email || !pw) { showError(err, '이메일과 비밀번호를 입력해 주세요.'); return; }
            const remember = $('na-login-save').checked;
            try {
                await firebaseAuth.setPersistence(remember
                    ? firebase.auth.Auth.Persistence.LOCAL
                    : firebase.auth.Auth.Persistence.SESSION);
                await firebaseAuth.signInWithEmailAndPassword(email, pw);
                // 아이디만 저장 (비밀번호는 앱이 저장하지 않음 — 브라우저 비밀번호 관리에 맡김)
                if (remember) localStorage.setItem(SAVED_EMAIL_KEY, $('na-login-email').value.trim());
                else localStorage.removeItem(SAVED_EMAIL_KEY);
                showError(err, '');
                hideModal();
            } catch (e) {
                showError(err, '이메일 또는 비밀번호가 올바르지 않습니다.');
            }
        });
        $('na-login-password').addEventListener('keydown', e => { if (e.key === 'Enter') $('na-login-submit').click(); });
        $('na-open-legacy').addEventListener('click', openWizard);
    }

    // ── 기존 회원 계정 전환 팝업 (3단계) ─────────────────────
    const wiz = { pin: null, name: '', email: '' };
    function setWizStep(n) {
        document.querySelectorAll('#legacy-wizard-modal .nat-view').forEach(v => v.classList.toggle('nat-hide', Number(v.dataset.nat) !== n));
        document.querySelectorAll('#legacy-wizard-modal .nat-step').forEach(s => {
            const k = Number(s.dataset.step);
            s.classList.toggle('is-active', k === n);
            s.classList.toggle('is-done', k < n);
        });
    }
    function openWizard() {
        wiz.pin = null; wiz.name = ''; wiz.email = '';
        $('nat-pin').value = '';
        $('nat-pw').value = ''; $('nat-pw2').value = '';
        $('nat-consent').checked = false;
        ['nat-error1', 'nat-error2', 'nat-error3'].forEach(id => showError($(id), ''));
        $('nat-match').textContent = '';
        renderRules($('nat-pw'), $('nat-rules'));
        refreshSubmit();
        setWizStep(1);
        $('legacy-wizard-modal').style.display = 'flex';
        $('nat-pin').focus();
    }
    // 이메일은 앞 2글자만 보여 주고 나머지는 가린다 (PIN만 아는 사람이 전체 주소를 알 수 없도록)
    function maskEmail(email) {
        const [id, domain] = String(email || '').split('@');
        if (!id) return '';
        const shown = id.slice(0, 2);
        return shown + '*'.repeat(Math.max(3, id.length - shown.length)) + '@' + (domain || '');
    }
    function closeWizard() {
        $('legacy-wizard-modal').style.display = 'none';
    }
    function refreshSubmit() {
        const ok = isPasswordValid($('nat-pw').value)
            && $('nat-pw').value === $('nat-pw2').value
            && $('nat-consent').checked;
        $('nat-submit').disabled = !ok;
    }
    function initWizard() {
        const pinInput = $('nat-pin');
        pinInput.addEventListener('input', () => { pinInput.value = pinInput.value.replace(/\D/g, '').slice(0, 6); });
        pinInput.addEventListener('keydown', e => { if (e.key === 'Enter') $('nat-lookup').click(); });

        $('nat-lookup').addEventListener('click', async () => {
            const pin = pinInput.value;
            const err = $('nat-error1');
            if (!/^\d{6}$/.test(pin)) { showError(err, '기존 PIN 6자리를 입력해 주세요.'); return; }
            if (window.__legacyDeadlinePassed && window.__legacyDeadlinePassed()) {
                showError(err, '계정 전환 기간이 종료되었습니다. 관리자에게 문의해 주세요.');
                return;
            }
            try {
                const snap = await firebaseDb.ref(`users/${pin}`).once('value');
                const u = snap.val();
                if (!u) { showError(err, '등록된 PIN이 없습니다. 신규 회원으로 가입해 주세요.'); return; }
                wiz.pin = pin;
                wiz.name = u.name || '';
                wiz.email = u.email || '';
                $('nat-name').textContent = wiz.name;
                $('nat-email-masked').textContent = maskEmail(wiz.email);
                showError(err, '');
                setWizStep(2);
            } catch (e) {
                showError(err, '회원 정보를 불러오지 못했습니다. 네트워크를 확인해 주세요.');
            }
        });
        $('nat-next2').addEventListener('click', () => {
            if (!wiz.pin) { setWizStep(1); return; }
            setWizStep(3);
        });
        document.querySelectorAll('#legacy-wizard-modal [data-back]').forEach(b => {
            b.addEventListener('click', () => setWizStep(Number(b.dataset.back)));
        });
        const pw = $('nat-pw'), pw2 = $('nat-pw2');
        const refresh3 = () => { renderRules(pw, $('nat-rules')); renderMatch(pw, pw2, $('nat-match')); refreshSubmit(); };
        pw.addEventListener('input', refresh3);
        pw2.addEventListener('input', refresh3);
        $('nat-consent').addEventListener('change', refreshSubmit);
        $('nat-close').addEventListener('click', closeWizard);

        $('nat-submit').addEventListener('click', async () => {
            const err = $('nat-error3');
            if (!wiz.pin || !wiz.email) { showError(err, '처음부터 다시 진행해 주세요.'); setWizStep(1); return; }
            if (!isCompanyEmail(wiz.email)) { showError(err, `회사 이메일(${EMAIL_DOMAIN})만 사용할 수 있습니다. 관리자에게 문의해 주세요.`); return; }
            if (!isPasswordValid(pw.value)) { showError(err, '비밀번호 규칙을 모두 만족해 주세요.'); return; }
            if (!renderMatch(pw, pw2, $('nat-match'))) { showError(err, '두 비밀번호가 일치하지 않습니다.'); return; }
            if (!$('nat-consent').checked) { showError(err, '개인정보 수집·이용에 동의해 주세요.'); return; }
            if (typeof window.__legacyMigrate !== 'function') {
                showError(err, '기존 회원 전환 기능은 아직 준비 중입니다. 관리자에게 문의해 주세요.');
                return;
            }
            try {
                // 계정 생성 → 기존 기록을 새 계정으로 옮기기 (서버 쪽 처리)
                const cred = await firebaseAuth.createUserWithEmailAndPassword(wiz.email, pw.value);
                await window.__legacyMigrate({ pin: wiz.pin, uid: cred.user.uid, email: wiz.email, consent: { version: CONSENT.version, agreedAt: Date.now() } });
                showError(err, '');
                closeWizard();
                hideModal();
            } catch (e) {
                showError(err, '전환에 실패했습니다: ' + (e && e.message ? e.message : e));
            }
        });
    }

    // ── 신규 회원 ───────────────────────────────────────────
    function initNew() {
        const pw = $('na-new-password'), pw2 = $('na-new-password2');
        const refresh = () => {
            renderRules(pw, $('na-new-rules'));
            renderMatch(pw, pw2, $('na-new-match'));
        };
        pw.addEventListener('input', refresh);
        pw2.addEventListener('input', refresh);
        $('na-new-submit').addEventListener('click', async () => {
            const err = $('na-new-error');
            const name = $('na-new-name').value.trim();
            const email = toFullEmail($('na-new-email').value);
            if (!name || !email || !pw.value) { showError(err, '이름, 이메일, 비밀번호를 모두 입력해 주세요.'); return; }
            if (!isCompanyEmail(email)) { showError(err, `회사 이메일(${EMAIL_DOMAIN})만 가입할 수 있습니다.`); return; }
            if (!isPasswordValid(pw.value)) { showError(err, '비밀번호 규칙을 모두 만족해 주세요.'); return; }
            if (!renderMatch(pw, pw2, $('na-new-match'))) { showError(err, '두 비밀번호가 일치하지 않습니다.'); return; }
            if (!$('na-new-consent').checked) { showError(err, '개인정보 수집·이용에 동의해 주세요.'); return; }
            if (typeof window.__registerNewMember !== 'function') {
                showError(err, '신규 가입 기능은 아직 준비 중입니다. 관리자에게 문의해 주세요.');
                return;
            }
            try {
                // 계정 생성 후 회사 메일로 인증 메일 발송. 인증이 끝나야 자동 승인된다.
                const cred = await firebaseAuth.createUserWithEmailAndPassword(email, pw.value);
                pending = { user: cred.user, name, email, consentAt: Date.now() };
                await cred.user.sendEmailVerification();
                showError(err, '');
                $('na-verify-desc').textContent = `${maskEmail(email)} 로 인증 메일을 보냈습니다.`;
                showModalView('verify');
            } catch (e) {
                showError(err, '가입에 실패했습니다: ' + (e && e.message ? e.message : e));
            }
        });
    }

    // ── 신규 회원: 메일 인증 확인 후 자동 승인 ───────────────
    let pending = null;
    function initVerify() {
        $('na-verify-resend').addEventListener('click', async () => {
            const err = $('na-verify-error');
            try {
                if (pending) await pending.user.sendEmailVerification();
                showError(err, '인증 메일을 다시 보냈습니다.');
            } catch (e) {
                showError(err, '메일을 다시 보내지 못했습니다. 잠시 후 다시 시도해 주세요.');
            }
        });
        $('na-verify-confirm').addEventListener('click', async () => {
            const err = $('na-verify-error');
            if (!pending) { showModalView('new'); return; }
            try {
                await pending.user.reload();
                if (!pending.user.emailVerified) {
                    showError(err, '아직 인증되지 않았습니다. 메일의 링크를 누른 뒤 다시 확인해 주세요.');
                    return;
                }
                // 인증 완료 → 승인됨 · 일반 회원으로 등록 (규칙: 인증된 회사 메일 + 일반 회원 + 권한 항목 없음)
                await firebaseDb.ref(`users/${pending.user.uid}`).set({
                    name: pending.name,
                    email: pending.email,
                    status: 'approved',
                    role: 'member',
                    registeredAt: Date.now(),
                    consent: { version: CONSENT.version, agreedAt: pending.consentAt }
                });
                pending = null;
                showError(err, '');
                await firebaseAuth.signOut();
                alert('가입이 완료되었습니다. 이제 로그인해서 이용할 수 있습니다.');
                showModalView('login');
            } catch (e) {
                showError(err, '가입 처리에 실패했습니다: ' + (e && e.message ? e.message : e));
            }
        });
    }

    // ── 비밀번호 초기화 ─────────────────────────────────────
    function initReset() {
        $('na-reset-submit').addEventListener('click', async () => {
            const err = $('na-reset-error');
            const email = toFullEmail($('na-reset-email').value);
            if (!email) { showError(err, '이메일을 입력해 주세요.'); return; }
            try {
                // 메일 링크가 Firebase 기본 화면이 아니라 이 사이트의 '새 비밀번호 설정' 화면으로 돌아오도록 설정
                await firebaseAuth.sendPasswordResetEmail(email, {
                    url: window.location.origin + window.location.pathname + '?newpw=1',
                    handleCodeInApp: true
                });
            } catch (e) { /* 가입 여부를 드러내지 않도록 결과와 무관하게 같은 안내 */ }
            showError(err, '');
            $('na-reset-done').classList.remove('hidden');
        });
    }

    // ── 재설정 메일 링크로 돌아온 경우: 새 비밀번호 설정 ───────
    let resetCode = null;
    function initSetPassword() {
        const pw = $('na-setpw-pw'), pw2 = $('na-setpw-pw2');
        const refresh = () => { renderRules(pw, $('na-setpw-rules')); renderMatch(pw, pw2, $('na-setpw-match')); };
        pw.addEventListener('input', refresh);
        pw2.addEventListener('input', refresh);
        $('na-setpw-submit').addEventListener('click', async () => {
            const err = $('na-setpw-error');
            if (!resetCode) { showError(err, '재설정 링크를 다시 확인해 주세요.'); return; }
            if (!isPasswordValid(pw.value)) { showError(err, '비밀번호 규칙을 모두 만족해 주세요.'); return; }
            if (!renderMatch(pw, pw2, $('na-setpw-match'))) { showError(err, '두 비밀번호가 일치하지 않습니다.'); return; }
            try {
                await firebaseAuth.confirmPasswordReset(resetCode, pw.value);
                resetCode = null;
                history.replaceState(null, '', window.location.pathname);
                showError(err, '');
                pw.value = ''; pw2.value = '';
                $('na-setpw-match').textContent = '';
                showModalView('login');
                alert('비밀번호가 변경되었습니다. 새 비밀번호로 로그인해 주세요.');
            } catch (e) {
                showError(err, '변경에 실패했습니다. 링크가 만료되었을 수 있으니 비밀번호 찾기를 다시 해 주세요.');
            }
        });
    }
    async function handleResetLink() {
        const params = new URLSearchParams(window.location.search);
        if (params.get('mode') !== 'resetPassword' || !params.get('oobCode')) return false;
        showModal();
        const code = params.get('oobCode');
        try {
            const email = await firebaseAuth.verifyPasswordResetCode(code);
            resetCode = code;
            $('na-setpw-email').textContent = `${email} 계정의 새 비밀번호를 정해 주세요.`;
            showModalView('setpw');
        } catch (e) {
            showModalView('reset');
            showError($('na-reset-error'), '재설정 링크가 만료되었거나 이미 사용되었습니다. 다시 요청해 주세요.');
        }
        return true;
    }

    function showModal() {
        const pinModal = $('pin-login-modal');
        if (pinModal) pinModal.style.display = 'none';
        $('new-auth-modal').classList.remove('hidden');
        $('new-auth-modal').style.display = 'flex';
    }
    function hideModal() {
        $('new-auth-modal').style.display = 'none';
        $('new-auth-modal').classList.add('hidden');
    }

    function init() {
        if (!$('new-auth-modal') || !$('legacy-wizard-modal')) return;
        initLogin(); initWizard(); initNew(); initVerify(); initReset(); initSetPassword();
        document.querySelectorAll('#new-auth-modal [data-goto]').forEach(btn => {
            btn.addEventListener('click', () => showModalView(btn.dataset.goto));
        });
        handleResetLink().then(handled => { if (!handled) showModal(); });
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
