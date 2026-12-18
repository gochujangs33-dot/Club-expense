// js/new-auth.js — 로그인 화면 전체: 이메일·비밀번호 로그인 / 기존 회원 계정 전환(3단계 팝업) / 신규 회원 / 비밀번호 초기화
// v1.7.178부터 유일한 로그인 화면 (PIN 로그인 화면 삭제). 로그인 성공 후 앱 접속은 js/auth-firebase.js(window.__loginWithPin)가 맡는다.
// 계정 전환은 PIN 기록의 회사 메일로 계정을 만들고, 그 메일의 인증을 마쳐야 PIN 기록이 연결된다 (v1.7.184, 규칙도 email_verified 요구).
// 전환된 계정으로 로그인하면 bridgeToPin 이 PIN 기록으로 앱에 접속시킨다.
// 신규 회원(PIN 없음)은 v1.7.190부터 'E' + 사번(예: E2531)을 회원 번호로 쓴다 — linkEmployeeRecord, 화면에는 E 없이 사번만 표시.
(function () {
    const NEW_AUTH_ENABLED = true;
    if (!NEW_AUTH_ENABLED) return;
    // 새 로그인이 켜진 경우에만 PIN 기한 차단·미전환 계정 정리가 동작하도록 알림 (js/legacy-cleanup.js)
    window.__newAuthEnabled = true;

    const $ = id => document.getElementById(id);
    const SAVED_EMAIL_KEY = 'club_saved_login_email';
    const EMAIL_DOMAIN = '@mmm.com'; // 회사 이메일 도메인 (확정 필요)
    // ── 개인정보 수집·이용 동의서 (v1.7.201, v3) ──
    // 계정 전환·신규 가입 두 화면이 이 내용 하나로 똑같이 표시된다 ([data-consent-box]).
    // 문구를 바꿀 때는 version 을 올리고, 원문을 저장소의 '개인정보_동의서_{버전}.md' 로 남길 것
    // (회원 기록·작업 로그에는 버전과 문구 지문(SHA-256)만 저장 → 원문 파일과 대조해 어떤 문구에 동의했는지 증명).
    const CONSENT = {
        version: 'v3',
        sections: [
            ['수집 항목', '이름, 사번, 회사 이메일, 소속 지역'],
            ['수집·이용 목적', '클럽 활동 관리(정산·참석 기록·회원 확인) 및 정산 보고 이메일 발송'],
            ['사용 제한', '위 목적 외에는 사용하지 않습니다. (광고·마케팅·제3자 제공 없음)'],
            ['보유 기간', '회사 규정에 따라 확정 예정 (확정 전까지 회원 탈퇴 또는 업무 종료 시까지)'],
            ['동의를 거부할 권리', '동의하지 않을 권리가 있으나, 이 경우 로그인 등 서비스를 이용할 수 없습니다.'],
            ['철회', '관리자에게 요청하면 계정과 개인정보를 삭제합니다.']
        ],
        note: '로그인 비밀번호는 인증 서버(Firebase)에 암호화되어 저장되며, 관리자를 포함해 누구도 볼 수 없습니다.'
    };
    function renderConsentBoxes() {
        document.querySelectorAll('[data-consent-box]').forEach(box => {
            box.textContent = '';
            CONSENT.sections.forEach(([title, body]) => {
                const p = document.createElement('p');
                const b = document.createElement('b');
                b.textContent = title;
                p.append(b, document.createElement('br'), body);
                box.appendChild(p);
            });
            const note = document.createElement('p');
            note.className = 'nat-consent-note';
            note.textContent = `※ ${CONSENT.note}`;
            const ver = document.createElement('p');
            ver.className = 'nat-consent-note';
            ver.textContent = `동의서 버전 ${CONSENT.version}`;
            box.append(note, ver);
        });
    }
    // 동의서 문구 지문: JSON.stringify({version, sections, note}) 의 SHA-256 (tools/consent-hash.js 와 같은 방식)
    let consentHashPromise = null;
    function consentHash() {
        if (!consentHashPromise) {
            const text = JSON.stringify({ version: CONSENT.version, sections: CONSENT.sections, note: CONSENT.note });
            consentHashPromise = (window.crypto && crypto.subtle)
                ? crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
                    .then(buf => Array.from(new Uint8Array(buf)).map(x => x.toString(16).padStart(2, '0')).join(''))
                    .catch(() => '')
                : Promise.resolve('');
        }
        return consentHashPromise;
    }
    // 회원 기록에 남길 동의 정보 — 동의 시각은 서버 시각 (DB 규칙이 now 와 같은지 확인)
    async function buildConsentRecord() {
        return { version: CONSENT.version, textHash: await consentHash(), agreedAt: firebase.database.ServerValue.TIMESTAMP };
    }
    // 작업 로그에 '개인정보 수집 동의' 기록 (추가만 가능한 로그, 회원 기록과 서로 대조용)
    async function logConsent({ name, employeeId, email, memberKey, kind }) {
        const hash = await consentHash();
        const shownKey = window.formatMemberKey ? window.formatMemberKey(memberKey) : memberKey;
        try {
            await firebaseDb.ref(ClubRegions.path(pending?.homeRegion || 'dongtan','auditLogs')).push({
                action: 'CREATE', actorName: name, actorPin: memberKey, actorRole: '회원',
                clientTimestamp: Date.now(), timestamp: firebase.database.ServerValue.TIMESTAMP,
                clubId: '', clubName: '',
                targetType: '개인정보 수집 동의', targetId: memberKey, targetLabel: `${name} (${shownKey})`,
                summary: `개인정보 수집·이용 동의 (${CONSENT.version}, ${kind}): ${name} (${shownKey})`,
                details: { 이름: name, 사번: employeeId || '-', 회사이메일: email, 동의서버전: CONSENT.version, 동의서지문: hash || '-', 경로: kind }
            });
        } catch (e) {
            // 회원 기록(consent)에는 이미 남았으므로 가입은 계속한다
            window.reportSaveFailure?.('개인정보 동의 로그', e, { notify: false });
        }
    }

    // 비밀번호 규칙 (v1.7.195): 6자 이상, 공백 불가 — 숫자만·문자만·섞어서 모두 가능 (Firebase 최소 길이도 6자)
    function checkPassword(pw) {
        return {
            length: pw.length >= 6,
            noSpace: !/\s/.test(pw)
        };
    }
    function isPasswordValid(pw) {
        const c = checkPassword(pw);
        return c.length && c.noSpace;
    }
    function renderRules(pwEl, listEl) {
        const c = checkPassword(pwEl.value);
        const items = [
            [c.length, '6자 이상 (숫자·영문·특수문자 자유)'], [c.noSpace, '공백 없음']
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
    // 아이디 칸 뒤에 '@mmm.com' 이 이미 붙어 보이므로, 브라우저 자동 완성·붙여넣기로 전체 주소가 들어오면 도메인을 떼어 낸다 (v1.7.194)
    function stripCompanyDomain(value) {
        return String(value || '').trim().replace(/@mmm\.com$/i, '');
    }
    function bindEmailPrefixInput(input) {
        if (!input) return;
        const fix = () => {
            const next = stripCompanyDomain(input.value);
            if (next !== input.value.trim()) input.value = next;
        };
        ['input', 'change', 'blur'].forEach(ev => input.addEventListener(ev, fix));
        // 브라우저 자동 완성은 input 이벤트 없이 값을 넣는 경우가 있어 잠시 뒤 한 번 더 확인
        input.addEventListener('focus', () => setTimeout(fix, 300));
    }
    function toFullEmail(prefix) {
        const v = stripCompanyDomain(prefix).toLowerCase();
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
    // v1.7.180 로그인 정책
    // - 사이트에 들어오면 항상 로그인 화면. 로그인 상태는 저장하지 않는다 (Persistence.NONE, 자동 로그인 없음).
    // - '로그인 정보 저장하기' = 다음 접속 때 아이디·비밀번호를 미리 채워 주는 것까지. [로그인]은 사용자가 직접 누른다.
    // - 비밀번호는 앱 저장소(localStorage)에 넣지 않고 브라우저 비밀번호 관리자에 저장한다 (PasswordCredential 또는 브라우저 자체 저장).
    function fillSavedLogin() {
        const saved = localStorage.getItem(SAVED_EMAIL_KEY);
        if (!saved) return;
        $('na-login-email').value = stripCompanyDomain(saved);
        $('na-login-save').checked = true;
        // 브라우저에 저장된 비밀번호를 채운다 (지원 브라우저: Chrome·Edge). 화면에 묻지 않고 조용히 가져올 수 있을 때만.
        if (window.PasswordCredential && navigator.credentials && navigator.credentials.get) {
            navigator.credentials.get({ password: true, mediation: 'silent' }).then(cred => {
                if (!cred || cred.type !== 'password') return;
                if (String(cred.id).toLowerCase() !== String(saved).toLowerCase()) return;
                if (!$('na-login-password').value) $('na-login-password').value = cred.password || '';
            }).catch(() => { /* 브라우저 자체 자동 채우기에 맡김 */ });
        }
    }
    function rememberLogin(prefix, pw, remember) {
        if (!remember) { localStorage.removeItem(SAVED_EMAIL_KEY); return; }
        localStorage.setItem(SAVED_EMAIL_KEY, prefix);
        if (window.PasswordCredential && navigator.credentials && navigator.credentials.store) {
            try {
                navigator.credentials.store(new PasswordCredential({ id: prefix, password: pw, name: prefix })).catch(() => {});
            } catch (_) { /* 미지원 브라우저는 자체 비밀번호 저장 안내에 맡김 */ }
        }
    }
    function initLogin() {
        fillSavedLogin();
        $('na-login-form').addEventListener('submit', async (ev) => {
            ev.preventDefault();
            const prefix = stripCompanyDomain($('na-login-email').value);
            const email = toFullEmail(prefix);
            const pw = $('na-login-password').value;
            const err = $('na-login-error');
            if (!email || !pw) { showError(err, '이메일과 비밀번호를 입력해 주세요.'); return; }
            const remember = $('na-login-save').checked;
            try {
                // 로그인 상태는 저장하지 않음 → 새로고침·재접속 시 항상 로그인 화면
                await firebaseAuth.setPersistence(firebase.auth.Auth.Persistence.NONE);
                await firebaseAuth.signInWithEmailAndPassword(email, pw);
                rememberLogin(prefix.toLowerCase(), pw, remember);
                showError(err, '');
                await bridgeOrShowLogin(firebaseAuth.currentUser);
            } catch (e) {
                showError(err, '이메일 또는 비밀번호가 올바르지 않습니다.');
            }
        });
        $('na-open-legacy').addEventListener('click', openWizard);
    }

    // ── 기존 회원 계정 전환 팝업 (3단계) ─────────────────────
    // ── 계정 전환 처리 (PIN 기록 → 새 이메일 계정) ─────────────
    // 순서: ① 계정 생성 + users/{uid} 기록 → ② PIN 기록 점유(users/{PIN}/migratedTo) → ③ 개인 임시 저장 복사 → ④ 감사 로그
    // 각 단계는 보안 규칙(database.rules.json, tools/build-database-rules.js 로 생성)이 따로 검사한다. ②에서 다른 계정이 먼저 점유하면 실패한다.
    // v1.7.184: 전환도 메일 인증이 끝나야 완료된다. PIN만 알아낸 사람은 그 PIN에 등록된 회사 메일을 열 수 없으므로 전환할 수 없다.
    // 1단계(startLegacyMigration): 계정 생성 또는 기존 계정 로그인 → 인증 메일 발송
    // 2단계(finishLegacyMigration): 메일 인증 확인 후 PIN 기록 연결 (규칙도 email_verified 를 요구)
    async function startLegacyMigration(email, password) {
        let cred;
        // 전환 직후 로그인 상태도 저장하지 않음 (다음 접속 때는 로그인 화면부터, v1.7.180)
        await firebaseAuth.setPersistence(firebase.auth.Auth.Persistence.NONE);
        try {
            cred = await firebaseAuth.createUserWithEmailAndPassword(email, password);
        } catch (e) {
            if (!e || e.code !== 'auth/email-already-in-use') throw e;
            // 이전 시도가 중간에 끊겨 같은 메일 계정만 남은 경우: 같은 비밀번호로 로그인해 이어서 진행
            try {
                cred = await firebaseAuth.signInWithEmailAndPassword(email, password);
            } catch (_) {
                throw new Error('이 회사 메일로 이미 만들어진 계정이 있습니다. 그때 정한 비밀번호를 입력하거나, 로그인 화면의 [비밀번호 찾기]로 재설정한 뒤 다시 전환해 주세요.');
            }
        }
        if (!cred.user.emailVerified) {
            try { await cred.user.sendEmailVerification(); }
            catch (_) { /* 잠시 전에 보낸 경우 등: 인증 화면의 [다시 보내기]로 재시도 */ }
        }
        return cred.user;
    }
    async function finishLegacyMigration(user, pin, name, role, employeeId) {
        if (!user.emailVerified) throw new Error('메일 인증이 아직 완료되지 않았습니다.');
        // 인증 직후 토큰을 새로 받아야 규칙의 email_verified 값이 반영된다
        await user.getIdToken(true);
        const uid = user.uid;
        const email = String(user.email || ''); // 규칙은 auth.token.email 과 그대로 비교한다
        const existing = (await firebaseDb.ref(`users/${uid}`).once('value')).val();
        if (!existing) {
            await firebaseDb.ref(`users/${uid}`).set({
                name, email, status: 'approved', role, migratedFrom: pin, legacyVerified: true,
                registeredAt: Date.now(), consent: await buildConsentRecord()
            });
            await logConsent({ name, employeeId, email, memberKey: pin, kind: '계정 전환' });
        } else if (existing.migratedFrom !== pin) {
            throw new Error('이미 다른 PIN과 연결된 계정입니다. 관리자에게 문의해 주세요.');
        }
        await firebaseDb.ref(`users/${pin}/migratedTo`).set(uid);
        const personal = (await firebaseDb.ref(`settlements/${pin}`).once('value')).val();
        if (personal) await firebaseDb.ref(`settlements/${uid}`).set(personal);
        const now = Date.now();
        await firebaseDb.ref('auditLogs').push({
            action: 'MIGRATE', actorName: name, actorPin: pin, actorRole: role,
            clientTimestamp: now, timestamp: now, clubId: '', clubName: '', details: {},
            summary: `계정 전환: ${name} (PIN ••${String(pin).slice(-2)} → 이메일 계정)`,
            targetType: '계정 전환', targetId: pin, targetLabel: name
        });
        return uid;
    }

    // ── 신규 회원 ↔ 사번 회원 번호 연결 (v1.7.190) ──
    // 신규 회원은 PIN 이 없으므로 'E' + 사번(예: E2531)을 회원 번호로 쓴다. PIN(6자리 숫자)과 겹치지 않도록 E 를 붙이고,
    // 화면에는 E 없이 사번만 보인다 (window.formatMemberKey). 구조는 기존 PIN 전환 회원과 같다:
    //   users/{uid}.migratedFrom = 'E2531'  ↔  users/E2531.migratedTo = uid
    // 신규 가입은 인덱스와 계정을 함께 저장한다. 구버전에서 연결이 중단된 계정은 아래에서 복구한다.
    // 가입 도중 끊겼거나 v1.7.189 이전에 가입한 회원은 다음 로그인 때 이 함수가 이어서 마무리한다.
    async function linkEmployeeRecord(user, profile) {
        const empId = String((profile && profile.employeeId) || '').trim();
        if (!EMPID_RE.test(empId)) throw new Error('사번이 등록되지 않은 계정입니다. 관리자에게 문의해 주세요.');
        const key = 'E' + empId;
        const name = String((profile && profile.name) || '');
        const idxRef = firebaseDb.ref(`employeeIndex/${empId}`);
        if (profile.migratedFrom === key) {
            const linked = (await firebaseDb.ref(`users/${key}/migratedTo`).once('value')).val();
            if (linked === user.uid) return key;
        }
        const idx = (await idxRef.once('value')).val();
        if (idx && idx.uid !== user.uid) throw new Error('이 사번은 다른 계정에 이미 등록되어 있습니다. 관리자에게 문의해 주세요.');
        if (!idx) await idxRef.set(await verifiedDirectoryClaim(name, empId, user.uid));
        if (profile.migratedFrom !== key) await firebaseDb.ref(`users/${user.uid}/migratedFrom`).set(key);
        const rec = (await firebaseDb.ref(`users/${key}`).once('value')).val();
        if (!rec) {
            await firebaseDb.ref(`users/${key}`).set({
                name, email: String(user.email || ''), employeeId: empId, status: 'approved', role: 'member',
                registeredAt: Number(profile.registeredAt) || Date.now(), migratedTo: user.uid
            });
        } else if (rec.migratedTo !== user.uid) {
            throw new Error('이 사번의 회원 기록이 다른 계정과 연결되어 있습니다. 관리자에게 문의해 주세요.');
        }
        return key;
    }

    // 이메일 로그인(또는 전환 직후) 계정을 연결된 회원 번호(기존 회원 PIN / 신규 회원 E+사번)로 앱에 접속시킨다.
    // 접속 처리(데이터 불러오기·화면 전환)는 js/auth-firebase.js 의 window.__loginWithPin 을 사용한다 (v1.7.178).
    async function bridgeToPin(user) {
        if (!user) return;
        try {
            const u = (await firebaseDb.ref(`users/${user.uid}`).once('value')).val();
            // 인증 완료 전에는 앱에 접근하지 못하게 한다 (전환 계정은 PIN 기록 메일 일치로 인증됨)
            if (!user.emailVerified && !(u && u.legacyVerified)) {
                alert('가입하고 인증 완료 전에는 이메일 인증 후 접근이 가능합니다. 메일의 인증 링크를 눌러 주세요.');
                await firebaseAuth.signOut();
                return;
            }
            // 관리자가 삭제한 회원 (v1.7.192~193): 로그인만으로는 회원 기록을 다시 만들지 않고, [신규 가입]으로 다시 가입하게 한다
            if (u && u.status === 'removed') {
                alert('관리자가 삭제한 계정입니다. 다시 이용하려면 [신규 가입]에서 같은 회사 메일과 비밀번호로 다시 가입해 주세요.');
                await firebaseAuth.signOut();
                return;
            }
            let pin = u && u.migratedFrom;
            // 신규 회원(PIN 전환 아님): 사번 회원 번호 연결이 안 끝났으면 여기서 마무리 (v1.7.190)
            if (u && !u.legacyVerified && u.status === 'approved' && (!pin || window.isEmployeeMemberKey(pin))) {
                pin = await linkEmployeeRecord(user, u);
            }
            if (!pin) { alert('회원 정보를 찾지 못했습니다. 기존 PIN 회원이라면 [기존 PIN으로 계정 전환]을 다시 진행하고, 신규 회원이라면 관리자에게 문의해 주세요.'); return; }
            const link = (await firebaseDb.ref(`users/${pin}/migratedTo`).once('value')).val();
            if (link !== user.uid) { alert('이 계정은 PIN 기록과 연결되어 있지 않습니다. 관리자에게 문의해 주세요.'); return; }
            // 이메일 로그인으로 본인 확인이 끝난 PIN 이므로 PIN 로그인 차단에서 제외
            window.__emailBridgePin = String(pin);
            if (typeof window.__loginWithPin !== 'function') throw new Error('로그인 모듈을 불러오지 못했습니다. 새로고침해 주세요.');
            await ClubRegions.bind(user, u, String(pin));
            if (ClubRegions.consoleOnly) return;
            await window.__loginWithPin(String(pin));
            ClubRegions.ready();
        } catch (e) {
            alert('앱 연결에 실패했습니다: ' + (e && e.message ? e.message : e));
        }
    }

    // 앱 연결 중에는 '로그인 확인 중' 화면으로 앱을 계속 가리고, 접속이 끝난 뒤에만 로그인 화면을 닫는다.
    // 연결에 실패하면(인증 전·신규 회원·오류) 로그인 입력 화면으로 돌아간다. (v1.7.179)
    async function bridgeOrShowLogin(user) {
        showModalView('checking');
        showModal();
        await bridgeToPin(user);
        if (window.AppState && window.AppState.isLoggedIn) {
            hideModal();
        } else {
            showModalView('login');
            showModal();
        }
    }

    const wiz = { pin: null, name: '', email: '', role: 'member', employeeId: '' };
    function setWizStep(n) {
        document.querySelectorAll('#legacy-wizard-modal .nat-view').forEach(v => v.classList.toggle('nat-hide', Number(v.dataset.nat) !== n));
        document.querySelectorAll('#legacy-wizard-modal .nat-step').forEach(s => {
            const k = Number(s.dataset.step);
            s.classList.toggle('is-active', k === n);
            s.classList.toggle('is-done', k < n);
        });
    }
    function openWizard() {
        wiz.pin = null; wiz.name = ''; wiz.email = ''; wiz.employeeId = '';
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
                if (u.migratedTo) { showError(err, '이미 계정 전환이 완료된 PIN입니다. 이메일·비밀번호로 로그인해 주세요.'); return; }
                if (!u.email || !isCompanyEmail(String(u.email))) { showError(err, '회사 이메일이 등록되지 않은 계정입니다. 관리자에게 문의해 주세요.'); return; }
                wiz.pin = pin;
                wiz.name = u.name || '';
                wiz.employeeId = String(u.employeeId || ''); // 동의 로그용 (관리자가 지정한 사번, 없으면 빈 값)
                wiz.email = String(u.email).toLowerCase();
                // 역할은 PIN 기록 기준 (002531·003645 등 기본 권한 포함)과 동일하게 판정
                wiz.role = (window.AppState && typeof window.AppState.normalizeUserRole === 'function')
                    ? window.AppState.normalizeUserRole(u, pin)
                    : (u.role || 'member');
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
            try {
                const user = await startLegacyMigration(wiz.email, pw.value);
                showError(err, '');
                closeWizard();
                if (user.emailVerified) {
                    // 이전 시도에서 메일 인증까지 마친 경우: 바로 PIN 기록을 연결하고 앱에 접속
                    await finishLegacyMigration(user, wiz.pin, wiz.name, wiz.role, wiz.employeeId);
                    await bridgeOrShowLogin(user);
                    return;
                }
                // 메일 인증 대기: 신규 가입과 같은 인증 화면을 쓰고, [인증 완료 확인] 때 전환을 마무리한다
                pending = { kind: 'legacy', user, pin: wiz.pin, name: wiz.name, email: wiz.email, role: wiz.role, employeeId: wiz.employeeId };
                $('na-verify-desc').textContent = `기존 PIN에 등록된 회사 메일 ${maskEmail(wiz.email)} 로 인증 메일을 보냈습니다. 메일 인증을 마쳐야 계정 전환이 완료됩니다.`;
                showModalView('verify');
                showModal();
            } catch (e) {
                showError(err, '전환에 실패했습니다: ' + (e && e.message ? e.message : e));
            }
        });
    }

    // ── 신규 회원 ───────────────────────────────────────────
    // ── 신규 회원: 이름으로 전사원 명부에서 사번 찾기 (v1.7.183) ──
    const EMPID_RE = /^[A-Za-z0-9-]{1,20}$/;
    // 기준 명부는 DB(settlements/000000/directory)다. 로그인 전에도 '정확한 이름' 한 명의 사번(id·ids)만 읽을 수 있다
    // (database.rules.json — 목록 조회·누적 횟수 읽기는 불가). v1.7.186: 공개 명부 파일 보조 조회 제거.
    const INVALID_KEY_RE = /[.#$\[\]\/]/;
    async function findEmployeeIds(name) {
        if (!name) return [];
        if (!INVALID_KEY_RE.test(name) && typeof firebaseDb !== 'undefined' && firebaseDb) {
            try {
                const base = `settlements/000000/directory/${name}`;
                const [idSnap, idsSnap] = await Promise.all([
                    firebaseDb.ref(`${base}/id`).once('value'),
                    firebaseDb.ref(`${base}/ids`).once('value')
                ]);
                const matches = new Map();
                idsSnap.forEach(child => {
                    const id = String(child.val() ?? '').trim();
                    if (EMPID_RE.test(id)) matches.set(id, { name, id, slot: child.key });
                });
                const id = String(idSnap.val() ?? '').trim();
                if (EMPID_RE.test(id) && !matches.has(id)) matches.set(id, { name, id });
                return [...matches.values()];
            } catch (_) { throw new Error('명부 조회에 실패했습니다. 다시 시도해 주세요.'); }
        }
        return [];
    }
    async function verifiedDirectoryClaim(name, id, uid) {
        const match = (await findEmployeeIds(name)).find(item => item.id === id);
        if (!match) throw new Error('명부에서 이름과 사번을 다시 확인해 주세요.');
        return match.slot ? { uid, name, slot: match.slot } : { uid, name };
    }
    function renderEmpIdHint(name, matches) {
        const hint = $('na-new-empid-hint');
        const empInput = $('na-new-empid');
        hint.textContent = '';
        hint.className = 'nat-empid-hint';
        if (!name) return;
        if (matches.length === 0) {
            hint.textContent = '명부에 없는 이름입니다. 관리자에게 등록을 요청해 주세요.';
            hint.classList.add('is-warn');
            return;
        }
        if (matches.length === 1) {
            empInput.value = matches[0].id;
            hint.textContent = `전사원 명부에서 찾았습니다: ${matches[0].name} (사번 ${matches[0].id})`;
            hint.classList.add('is-ok');
            return;
        }
        // 동명이인: 본인 사번을 고르게 한다 (textContent 로만 표시)
        hint.textContent = `같은 이름이 ${matches.length}명 있습니다. 본인 사번을 선택해 주세요: `;
        matches.forEach(m => {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'nat-empid-choice' + (empInput.value === m.id ? ' is-selected' : '');
            b.textContent = m.id;
            b.addEventListener('click', () => {
                empInput.value = m.id;
                hint.querySelectorAll('.nat-empid-choice').forEach(x => x.classList.toggle('is-selected', x === b));
            });
            hint.appendChild(b);
        });
    }
    function initEmpIdLookup() {
        const nameInput = $('na-new-name');
        let timer;
        nameInput.addEventListener('input', () => {
            clearTimeout(timer);
            $('na-new-empid').value = '';
            renderEmpIdHint('', []);
            const name = nameInput.value.trim();
            if (!name) return;
            timer = setTimeout(async () => {
                try {
                    const matches = await findEmployeeIds(name);
                    if (nameInput.value.trim() === name) renderEmpIdHint(name, matches);
                } catch (error) {
                    if (nameInput.value.trim() === name) $('na-new-empid-hint').textContent = error.message;
                }
            }, 250);
        });
    }

    function initNew() {
        initEmpIdLookup();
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
            const homeRegion = $('na-new-region').value;
            if (!ClubRegions.valid(homeRegion)) { showError(err, '소속 지역을 선택해 주세요.'); return; }
            const empId = $('na-new-empid').value.trim();
            const email = toFullEmail($('na-new-email').value);
            if (!name || !email || !pw.value) { showError(err, '이름, 이메일, 비밀번호를 모두 입력해 주세요.'); return; }
            if (!empId) { showError(err, '명부에서 본인 사번을 선택해 주세요.'); return; }
            if (!EMPID_RE.test(empId)) { showError(err, '사번은 영문·숫자로만 입력해 주세요.'); return; }
            if (!isCompanyEmail(email)) { showError(err, `회사 이메일(${EMAIL_DOMAIN})만 가입할 수 있습니다.`); return; }
            if (!isPasswordValid(pw.value)) { showError(err, '비밀번호 규칙을 모두 만족해 주세요.'); return; }
            if (!renderMatch(pw, pw2, $('na-new-match'))) { showError(err, '두 비밀번호가 일치하지 않습니다.'); return; }
            if (!$('na-new-consent').checked) { showError(err, '개인정보 수집·이용에 동의해 주세요.'); return; }
            try {
                // 계정 생성 후 회사 메일로 인증 메일 발송. 인증이 끝나야 자동 승인된다.
                await firebaseAuth.setPersistence(firebase.auth.Auth.Persistence.NONE);
                let user;
                try {
                    user = (await firebaseAuth.createUserWithEmailAndPassword(email, pw.value)).user;
                } catch (ce) {
                    if (!ce || ce.code !== 'auth/email-already-in-use') throw ce;
                    // 이미 만들어진 메일 계정 (v1.7.193): 관리자가 삭제한 회원의 재가입, 또는 가입 도중 끊긴 경우 → 같은 비밀번호로 이어서 진행
                    try {
                        user = (await firebaseAuth.signInWithEmailAndPassword(email, pw.value)).user;
                    } catch (_) {
                        showError(err, '이미 가입된 회사 메일입니다. 예전에 정한 비밀번호를 입력하거나, 로그인 화면의 [비밀번호 찾기]로 재설정한 뒤 다시 가입해 주세요.');
                        return;
                    }
                    const existing = (await firebaseDb.ref(`users/${user.uid}`).once('value')).val();
                    if (existing && existing.status !== 'removed') {
                        await firebaseAuth.signOut();
                        showError(err, '이미 가입이 끝난 계정입니다. 로그인 화면에서 로그인해 주세요.');
                        return;
                    }
                }
                pending = { user, name, email, employeeId: empId, homeRegion };
                if (!user.emailVerified) await user.sendEmailVerification();
                showError(err, '');
                $('na-verify-desc').textContent = user.emailVerified
                    ? `${maskEmail(email)} 은 이미 메일 인증이 끝난 계정입니다. 아래 [인증 완료 확인]을 누르면 가입이 완료됩니다.`
                    : `${maskEmail(email)} 로 인증 메일을 보냈습니다. 가입하고 인증 완료 전에는 이메일 인증 후 접근이 가능합니다.`;
                showModalView('verify');
            } catch (e) {
                showError(err, '가입에 실패했습니다: ' + (e && e.message ? e.message : e));
            }
        });
    }

    // ── 신규 회원: 메일 인증 확인 후 자동 승인 ───────────────
    let pending = null;
    function initVerify() {
        $('na-verify-back').addEventListener('click', () => window.location.reload());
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
            $('na-verify-confirm').disabled = true;
            try {
                await pending.user.reload();
                if (!pending.user.emailVerified) {
                    showError(err, '아직 인증되지 않았습니다. 메일의 링크를 누른 뒤 다시 확인해 주세요.');
                    return;
                }
                // 인증 직후 토큰을 새로 받아야 규칙의 email_verified 값이 반영된다
                await pending.user.getIdToken(true);
                if (pending.kind === 'legacy') {
                    // 기존 PIN 회원 전환: 메일 인증 확인 → PIN 기록 연결 → 앱 접속
                    const p = pending;
                    await finishLegacyMigration(p.user, p.pin, p.name, p.role, p.employeeId);
                    pending = null;
                    showError(err, '');
                    await bridgeOrShowLogin(p.user);
                    return;
                }
                // v1.7.184: 같은 사번으로 이미 가입된 계정이 있으면 새 가입을 막는다.
                // employeeIndex/{사번} = {uid, name} 은 최초 가입 때 한 번만 기록되고 (규칙 .validate), 다른 계정이 덮어쓸 수 없다.
                if(!ClubRegions.valid(pending.homeRegion)){
                    showError(err,'선택한 지역의 운영이 중지되었습니다. 가입 화면으로 돌아가 지역을 다시 선택해 주세요.');
                    return;
                }
                const claim = await verifiedDirectoryClaim(pending.name, pending.employeeId, pending.user.uid);
                const indexPath = `employeeIndex/${pending.employeeId}`;
                // 다른 회원의 인덱스는 읽을 수 없으며, 이미 등록된 사번은 덮어쓰지 않는다.
                const idx = (await firebaseDb.ref(indexPath).once('value')).val();
                if (idx && idx.uid !== pending.user.uid) throw new Error('이미 등록된 사번입니다.');
                // 인증 완료 → 승인됨 · 일반 회원으로 등록 (규칙: 인증된 회사 메일 + 일반 회원 + 권한 항목 없음)
                // v1.7.190: 회원 번호 = 'E' + 사번 — 계정 기록에 연결 번호를 함께 넣고, 사번 회원 기록(users/E{사번})을 만든다
                const registeredAt = Date.now();
                const memberKey = 'E' + pending.employeeId;
                // 앞선 시도에서 계정 기록까지 만들고 끊긴 경우에는 계정 기록을 다시 쓰지 않고 연결만 이어서 한다
                let profile = (await firebaseDb.ref(`users/${pending.user.uid}`).once('value')).val();
                // 관리자가 삭제한 계정(status removed)의 재가입은 새 계정 기록·새 동의로 덮어쓴다 (v1.7.193, 규칙도 removed 일 때만 덮어쓰기 허용)
                if (!profile || profile.status === 'removed') {
                    profile = {
                        name: pending.name,
                        email: pending.email,
                        employeeId: pending.employeeId,
                        status: 'approved',
                        role: 'member',
                        registeredAt,
                        migratedFrom: memberKey, homeRegion: pending.homeRegion,
                        // 동의 기록: 버전·문구 지문·서버 시각 (v1.7.191). 가입 화면에서 동의서를 보고 체크해야만 여기까지 온다.
                        consent: await buildConsentRecord()
                    };
                    const updates = { [`users/${pending.user.uid}`]: profile };
                    if (!idx) updates[indexPath] = claim;
                    await firebaseDb.ref().update(updates);
                    await logConsent({ name: pending.name, employeeId: pending.employeeId, email: pending.email, memberKey, kind: '신규 가입' });
                }
                await linkEmployeeRecord(pending.user, profile);
                pending = null;
                showError(err, '');
                await firebaseAuth.signOut();
                alert('가입이 완료되었습니다. 이제 로그인해서 이용할 수 있습니다.');
                showModalView('login');
            } catch (e) {
                showError(err, /permission_denied/i.test(String(e))
                    ? '이미 등록된 사번이거나 명부와 일치하지 않습니다. 관리자에게 문의해 주세요.'
                    : '가입 처리에 실패했습니다: ' + (e?.message || e));
            } finally {
                $('na-verify-confirm').disabled = false;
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
        $('new-auth-modal').classList.remove('hidden');
        $('new-auth-modal').style.display = 'flex';
    }
    function hideModal() {
        $('new-auth-modal').style.display = 'none';
        $('new-auth-modal').classList.add('hidden');
    }

    function init() {
        if (!$('new-auth-modal') || !$('legacy-wizard-modal')) return;
        renderConsentBoxes(); // 계정 전환·신규 가입 동의서를 같은 내용으로 채운다
        ['na-login-email', 'na-new-email', 'na-reset-email'].forEach(id => bindEmailPrefixInput($(id)));
        initLogin(); initWizard(); initNew(); initVerify(); initReset(); initSetPassword();
        // 로그아웃·상단 [로그인] 버튼에서 이전 PIN 화면 대신 새 로그인 화면을 연다 (js/auth-firebase.js)
        window.__showNewAuthLogin = () => { showModalView('login'); showModal(); };
        document.querySelectorAll('#new-auth-modal [data-goto]').forEach(btn => {
            btn.addEventListener('click', () => showModalView(btn.dataset.goto));
        });
        if (ClubRegions.host) {
            bridgeOrShowLogin(firebaseAuth.currentUser).then(() => ClubRegions.host.complete(AppState.isLoggedIn));
            return;
        }
        handleResetLink().then(handled => {
            if (handled) return;
            // 첫 화면: '로그인 확인 중' (HTML 에서 처음부터 표시되어 사용자 페이지가 보이지 않음)
            showModalView('checking');
            showModal();
            let decided = false;
            const showLoginForm = () => { if (decided) return; decided = true; showModalView('login'); showModal(); };
            // 인증 상태 확인이 늦어지면 로그인 입력 화면을 보여 준다
            const fallback = setTimeout(showLoginForm, 6000);
            const unsub = firebaseAuth.onAuthStateChanged(user => {
                unsub();
                clearTimeout(fallback);
                if (decided) return;
                if (user && !user.isAnonymous) {
                    // 이전 버전에서 저장된 이메일 로그인 세션이 남아 있으면 자동 접속하지 않고 정리한다.
                    // 로그아웃 후 PIN 조회(계정 전환)에 필요한 익명 세션을 다시 만든 뒤 로그인 화면을 보여 준다. (v1.7.180)
                    firebaseAuth.signOut()
                        .then(() => firebaseAuth.signInAnonymously())
                        .catch(err => console.warn('저장된 로그인 정리:', err && err.message ? err.message : err))
                        .finally(showLoginForm);
                } else {
                    showLoginForm();
                }
            });
        });
    }
    if (document.readyState === 'loading' || ClubRegions.host) document.addEventListener('DOMContentLoaded', init, {once:true});
    else init();
})();
