// js/legacy-cleanup.js — PIN 로그인 기한(무료 방식) · 미전환 계정 정리 (보안 강화 2단계)
// 기한 날짜는 LEGACY_DEADLINE 에 'YYYY-MM-DD' 로 넣는다. null 이면 기한 미적용 (현재 동작 그대로).
// 기한이 지나면: PIN 로그인·계정 전환 차단 + 관리자 '기한 지난 미전환 계정 정리' 버튼으로만 정리한다 (자동 삭제 없음).
// 정리 대상: users/{PIN} 중 migratedTo 가 없는 일반 회원 (관리자 권한 계정은 제외).
// 삭제 경로: users/{PIN}, settlements/{PIN} 만. globalHistory(정산 이력·정산인 이름)와 전사원 명부 누적 횟수는 건드리지 않는다.
(function () {
    const LEGACY_DEADLINE = '2027-01-08'; // 그 날 23:59:59 KST 까지 전환 가능
    const ADMIN_ROLES = ['president', 'developer', 'admin'];

    // 새 이메일 로그인이 꺼져 있으면(js/new-auth.js NEW_AUTH_ENABLED=false) 기한이 지나도 차단하지 않는다.
    // → 새 로그인 준비 전에 기한이 지나 전 회원이 잠기는 사고 방지
    function deadlinePassed() {
        if (!window.__newAuthEnabled) return false;
        if (!LEGACY_DEADLINE) return false;
        const end = new Date(LEGACY_DEADLINE + 'T23:59:59+09:00').getTime();
        return Number.isFinite(end) && Date.now() > end;
    }
    window.__legacyDeadlinePassed = deadlinePassed;

    function isPinKey(k) { return /^\d{6}$/.test(String(k)); }

    async function findTargets() {
        const snap = await firebaseDb.ref('users').once('value');
        const users = snap.val() || {};
        const me = window.AppState ? window.AppState.currentPin : null;
        return Object.keys(users).filter(pin => {
            const u = users[pin];
            if (!u || !isPinKey(pin) || pin === me) return false;
            if (u.migratedTo) return false;                 // 전환 완료 계정은 대상 아님
            if (ADMIN_ROLES.includes(u.role)) return false; // 관리자 권한 계정은 자동 정리 대상에서 제외
            return true;
        }).map(pin => ({ pin, name: users[pin].name || '(이름 없음)' }));
    }

    async function runCleanup() {
        if (!window.__newAuthEnabled) { showAlertModal('새 이메일 로그인이 아직 켜지지 않아 정리를 실행할 수 없습니다.'); return; }
        if (!LEGACY_DEADLINE) { showAlertModal('PIN 로그인 기한이 아직 정해지지 않았습니다.'); return; }
        if (!deadlinePassed()) { showAlertModal(`기한(${LEGACY_DEADLINE})이 아직 지나지 않았습니다.`); return; }
        if (!window.firebaseDb) { showAlertModal('Firebase가 연결되지 않았습니다.'); return; }

        let targets;
        try { targets = await findTargets(); }
        catch (e) { showAlertModal('대상 계정을 불러오지 못했습니다: ' + (e && e.message ? e.message : e)); return; }
        if (targets.length === 0) { showAlertModal('기한 지난 미전환 계정이 없습니다.'); return; }

        const list = targets.map(t => `· ${t.name} (PIN ••${t.pin.slice(-2)})`).join('\n');
        const msg = `미전환 계정 ${targets.length}명의 로그인 정보(users)와 개인 임시 저장(settlements)을 삭제합니다.\n`
            + `정산 이력(정산인 이름 포함)과 전사원 명부 누적 횟수는 그대로 남습니다.\n되돌릴 수 없습니다.\n\n${list}`;
        showConfirmModal(msg, async () => {
            const updates = {};
            targets.forEach(t => {
                updates[`users/${t.pin}`] = null;
                updates[`settlements/${t.pin}`] = null;
            });
            try {
                await firebaseDb.ref().update(updates);
                showAlertModal(`${targets.length}명의 미전환 계정 정리를 마쳤습니다. 목록은 새로고침 후 반영됩니다.`);
            } catch (e) {
                showAlertModal('정리에 실패했습니다: ' + (e && e.message ? e.message : e));
            }
        }, '정리 실행', '미전환 계정 정리', '🧹');
    }

    function init() {
        const btn = document.getElementById('legacy-cleanup-btn');
        if (btn) btn.addEventListener('click', runCleanup);
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
