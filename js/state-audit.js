// ═══════════════════════════════════════════════════════════════════════
// js/state-audit.js — AppState: 권한 역할 판정 · 감사 로그(작업 기록) 작성 (v1.7.115 app.js에서 분리)
//  app.js 의 AppState 객체에 Object.assign 으로 메서드를 붙인다. 메서드 본문은 app.js 시절과 동일하다.
//  index.html 에서 app.js 바로 뒤, js/directory.js 앞에 로드된다 (명부 모듈의 덮어쓰기 순서 유지).
// ═══════════════════════════════════════════════════════════════════════

Object.assign(AppState, {
    normalizeUserRole(userData, pin) {
        const p = String(pin || '');
        if (userData && typeof userData.role === 'string' && ['president', 'developer', 'admin', 'member'].includes(userData.role)) {
            if (userData.role === 'member' && !userData.roleUpdatedAt) {
                if (p === '002531') return 'developer';
                if (p === '003645') return 'president';
            }
            return userData.role;
        }
        if (userData && userData.isAdmin === true) return 'admin';
        // 초기 기본 권한 (002531=김종필 개발자, 003645=이현준 회장)
        if (p === '002531') return 'developer';
        if (p === '003645') return 'president';
        return 'member';
    },

    checkHasAdminAccess(userData, pin) {
        const role = this.normalizeUserRole(userData, pin);
        return Boolean((userData && userData.isAdmin === true) || role === 'president' || role === 'developer' || role === 'admin');
    },

    getRoleLabel(role, isAdmin = false) {
        if (role === 'president') return '회장';
        if (role === 'developer') return '개발자';
        if (role === 'admin') return '관리자';
        return isAdmin ? '관리자' : '일반 회원';
    },

    // 감사 로그는 공유 데이터 변경의 원인 추적용이며 auditLogs/{pushKey}에 추가 전용으로 기록한다.
    // 사진·영수증 원문이나 비밀값은 저장하지 않고, 화면에서 식별 가능한 요약과 숫자 변경값만 남긴다.
    getAuditActor(actorOverride = null) {
        const pin = String(actorOverride?.pin || this.currentPin || 'offline');
        const name = String(actorOverride?.name || this.userName || '오프라인 사용자');
        const role = actorOverride?.role || (pin === 'offline' ? '오프라인' : this.getRoleLabel(this.userRole, this.hasAdminAccess));
        return { pin, name, role };
    },

    // 로그인/접속 및 정산내용 초기화는 감사 로그 대상에서 제외한다.
    isLoginAuditEvent(event = {}) {
        const action = String(event.action || '').trim().toUpperCase();
        const targetType = String(event.targetType || '').replace(/\s+/g, '').toLowerCase();
        return action === 'LOGIN' || action === 'SIGNIN'
            || ['로그인', '로그인이력', '로그인기록', '접속', '접속이력', '접속기록', 'login', 'signin'].includes(targetType);
    },

    isExcludedAuditEvent(event = {}) {
        if (this.isLoginAuditEvent(event)) return true;
        const actorPin = String(event.actorPin || '').trim().toLowerCase();
        const targetType = String(event.targetType || '').replace(/\s+/g, '').toLowerCase();
        const summary = String(event.summary || '').replace(/\s+/g, '').toLowerCase();
        if (actorPin === 'system' || targetType.includes('자동동기화') || targetType.includes('정산초기화') || summary.includes('정산내용을초기화') || summary.includes('정산내용초기화') || summary.includes('정산초기화')) {
            return true;
        }
        return false;
    },

    buildAuditEntry(event = {}, actorOverride = null) {
        const actor = this.getAuditActor(actorOverride);
        const cleanText = (value, max = 500) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
        const details = {};
        Object.entries(event.details || {}).slice(0, 30).forEach(([key, value]) => {
            if (value === undefined) return;
            const safeKey = cleanText(key, 80);
            if (!safeKey || /password|secret|token|receipt|photo|image/i.test(safeKey)) return;
            if (value === null || typeof value === 'number' || typeof value === 'boolean') {
                details[safeKey] = value;
            } else {
                details[safeKey] = cleanText(value, 500);
            }
        });
        return {
            timestamp: (typeof firebase !== 'undefined' && firebase.database?.ServerValue?.TIMESTAMP) || Date.now(),
            clientTimestamp: Date.now(),
            actorPin: actor.pin,
            actorName: cleanText(actor.name, 100),
            actorRole: cleanText(actor.role, 30),
            action: cleanText(event.action || 'UPDATE', 20).toUpperCase(),
            targetType: cleanText(event.targetType || '기타', 80),
            targetId: cleanText(event.targetId || '', 160),
            targetLabel: cleanText(event.targetLabel || '', 200),
            summary: cleanText(event.summary || '', 500),
            clubId: cleanText(event.clubId !== undefined ? event.clubId : (this.clubId || ''), 160),
            clubName: cleanText(event.clubName !== undefined ? event.clubName : (this.clubName || ''), 160),
            details
        };
    },

    appendAuditUpdate(updates, event, actorOverride = null) {
        if (!this.firebaseDb || !updates || !event || this.isExcludedAuditEvent(event)) return null;
        const logKey = this.firebaseDb.ref('auditLogs').push().key;
        if (!logKey) return null;
        updates[`auditLogs/${logKey}`] = this.buildAuditEntry(event, actorOverride);
        return logKey;
    },

    writeAuditLog(event, actorOverride = null) {
        if (!this.firebaseDb || !event || this.isExcludedAuditEvent(event)) return Promise.resolve(false);
        const logKey = this.firebaseDb.ref('auditLogs').push().key;
        if (!logKey) return Promise.resolve(false);
        return this.firebaseDb.ref(`auditLogs/${logKey}`).set(this.buildAuditEntry(event, actorOverride))
            .then(() => true)
            .catch(err => {
                console.error('감사 로그 저장 실패:', err);
                return false;
            });
    },

    writeAuditAfterSave(savePromise, event) {
        Promise.resolve(savePromise).then(synced => {
            if (synced) this.writeAuditLog(event);
        }).catch(err => console.error('감사 로그 연결 실패:', err));
        return savePromise;
    },
});
