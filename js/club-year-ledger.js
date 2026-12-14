// ═══════════════════════════════════════════════════════════════════════
// js/club-year-ledger.js — 클럽 사용 예산·상품비 누적을 "정산일 연도"별로 분리 저장 (v1.7.159)
//
//  ■ 저장 원칙
//    - 사용액의 기준(원본)은 globalHistory 의 각 이력과 그 정산일(settlementDate) 연도다.
//    - yearlyClubRegistry/{연도}/{clubId}.usedBudget·prizeUsed 는 그 연도 이력만의 누적 캐시다.
//    - 공용 clubRegistry/{clubId} 는 "실제 올해" 캐시이므로 올해 정산일 이력만 반영한다.
//    - 해당 연도 스냅샷(yearlyClubRegistry/{연도})이 없는 과거 연도에는 쓰지 않는다.
//      (일부 필드만 쓰면 그 연도 클럽 목록이 깨지므로 — 그 연도 사용액은 이력 합계로 계산된다)
//
//  ■ 사용처: 정산 확정(finalizeSettlement) · 이력 수정(updateHistoryEntry) · 이력 삭제(관리자/사용자)
//    여러 변경을 한 번에 넘기면 같은 경로끼리 합산한 순수 차액만 서버 증분으로 기록한다.
//    (예: 같은 해 안에서 수정 → 차액만, 정산일 연도가 바뀐 수정 → 옛 연도 -원래 금액, 새 연도 +새 금액)
//
//  index.html 에서 js/calc-locked.js 바로 뒤, js/settlement-history.js 앞에 로드된다.
// ═══════════════════════════════════════════════════════════════════════

window.ClubYearLedger = (function () {
    // 읽기 전에 버전을 확보하고 같은 루트 update에 다음 버전을 포함한다.
    async function revision(db) {
        const version = (await db.ref('settlementRevision').once('value')).val() ?? 0;
        if (!Number.isSafeInteger(version) || version < 0) throw new Error('정산 버전을 확인할 수 없습니다.');
        return version;
    }
    async function commit(db, version, updates) {
        try {
            await db.ref().update({ ...updates, settlementRevision: version + 1 });
        } catch (error) {
            if (await revision(db).catch(() => version) !== version) {
                throw new Error('다른 정산 작업이 먼저 저장되었습니다. 최신 이력과 잔여 예산을 확인한 뒤 다시 시도해 주세요.');
            }
            throw error;
        }
    }
    function currentYear() {
        return new Date().getFullYear();
    }

    // 'YYYY-MM-DD' 또는 연도 숫자 → 연도. 알 수 없으면 올해
    function yearFromDate(ymd) {
        const y = parseInt(String(ymd || '').slice(0, 4), 10);
        return Number.isFinite(y) && y > 1900 ? y : currentYear();
    }

    // 정산 이력 → 정산일 연도 (getHistoryEntryYear 와 동일 기준: settlementDate 우선, 없으면 저장 시각)
    function entryYear(entry) {
        const y = typeof getHistoryEntryYear === 'function' ? getHistoryEntryYear(entry) : NaN;
        return Number.isFinite(y) ? y : currentYear();
    }

    // 정산 화면에서 지금 입력 중인 정산의 연도 = 정산 날짜 입력값의 연도
    function settlementYear() {
        const input = typeof document !== 'undefined' ? document.getElementById('settlement-date-input') : null;
        if (input && input.value) return yearFromDate(input.value);
        return currentYear();
    }

    // 변경 목록을 경로별로 합산 → { path: 순수 차액 }
    function collectDeltas(state, changes) {
        const nowY = currentYear();
        const deltas = {};
        const add = (path, value) => {
            if (!value) return;
            deltas[path] = (deltas[path] || 0) + value;
        };
        (changes || []).forEach(change => {
            if (!change || !change.clubId) return;
            const clubId = String(change.clubId);
            const year = Number(change.year) || nowY;
            const support = Number(change.support) || 0;
            const prize = Number(change.prize) || 0;
            const yKey = String(year);
            const hasYearlyClub = Boolean(
                state && state.yearlyClubRegistry
                && state.yearlyClubRegistry[yKey]
                && state.yearlyClubRegistry[yKey][clubId]
            );
            if (hasYearlyClub) {
                add(`yearlyClubRegistry/${yKey}/${clubId}/usedBudget`, support);
                add(`yearlyClubRegistry/${yKey}/${clubId}/prizeUsed`, prize);
            }
            if (year === nowY) {
                add(`clubRegistry/${clubId}/usedBudget`, support);
                add(`clubRegistry/${clubId}/prizeUsed`, prize);
            }
        });
        Object.keys(deltas).forEach(path => {
            if (!deltas[path]) delete deltas[path];
        });
        return deltas;
    }

    // Firebase 루트 다중 경로 update 객체에 서버 증분을 추가한다 (호출부가 한 번의 update 로 원자 저장)
    function addUsageUpdates(state, firebaseUpdates, changes) {
        const deltas = collectDeltas(state, changes);
        Object.entries(deltas).forEach(([path, value]) => {
            firebaseUpdates[path] = firebase.database.ServerValue.increment(value);
        });
        return deltas;
    }

    // 원격 저장이 성공한 뒤 로컬 캐시에도 같은 차액을 반영한다 (실시간 리스너가 곧 서버값으로 다시 맞춘다)
    function applyLocal(state, deltas) {
        if (!state || !deltas) return;
        // 온라인에서는 Firebase value 리스너가 이미 반영한 증분을 다시 더하지 않는다.
        if (state.isLoggedIn && state.firebaseDb && state._clubSyncActive) return;
        const nowY = currentYear();
        const activeY = typeof state.getActiveQueryYear === 'function' ? state.getActiveQueryYear() : nowY;
        const bump = (obj, field, value) => {
            if (!obj || typeof obj !== 'object') return;
            obj[field] = Math.max(0, (Number(obj[field]) || 0) + value);
        };
        Object.entries(deltas).forEach(([path, value]) => {
            const parts = path.split('/');
            if (parts[0] === 'yearlyClubRegistry') {
                const [, yKey, clubId, field] = parts;
                const yearly = state.yearlyClubRegistry && state.yearlyClubRegistry[yKey];
                bump(yearly && yearly[clubId], field, value);
                // 화면용 clubRegistry 가 그 연도 기준이면 함께 갱신 (올해는 아래 clubRegistry 경로에서 처리)
                if (Number(yKey) === activeY && Number(yKey) !== nowY) {
                    bump(state.clubRegistry && state.clubRegistry[clubId], field, value);
                }
            } else if (parts[0] === 'clubRegistry') {
                const [, clubId, field] = parts;
                bump(state._baseClubRegistry && state._baseClubRegistry[clubId], field, value);
                if (activeY === nowY) {
                    bump(state.clubRegistry && state.clubRegistry[clubId], field, value);
                }
            }
        });
    }

    // 1회성 승인(85k 초과 / 시설 전액)을 끌 경로 — 공용 + 올해 + 정산 연도 스냅샷 모두
    // (화면의 올해 클럽 목록은 yearlyClubRegistry/{올해} 를 먼저 읽으므로 그쪽도 반드시 꺼야 한다)
    function addApprovalResetUpdates(state, firebaseUpdates, clubId, years) {
        if (!clubId) return;
        const fields = ['allowOverLimitSupport', 'allowFacilityFullBudget'];
        fields.forEach(field => { firebaseUpdates[`clubRegistry/${clubId}/${field}`] = false; });
        const yearKeys = new Set([String(currentYear()), ...(years || []).map(String)]);
        yearKeys.forEach(yKey => {
            const yearly = state && state.yearlyClubRegistry && state.yearlyClubRegistry[yKey];
            if (yearly && yearly[clubId]) {
                fields.forEach(field => {
                    firebaseUpdates[`yearlyClubRegistry/${yKey}/${clubId}/${field}`] = false;
                    yearly[clubId][field] = false;
                });
            }
        });
    }

    // ── 지난 연도 조회 전용 (v1.7.160) ──
    // 올해보다 이전 연도의 정산 이력은 확인만 가능 — 수정·삭제·새 정산 등록 불가
    function isPastYear(year) {
        const y = Number(year);
        return Number.isFinite(y) && y < currentYear();
    }
    function isPastYearEntry(entry) {
        return isPastYear(entryYear(entry));
    }
    function pastYearMessage(year, action = '수정') {
        return `${year}년 정산 이력은 확인만 가능합니다.\n지난 연도 자료는 ${action}할 수 없습니다.`;
    }

    return {
        revision,
        commit,
        isPastYear,
        isPastYearEntry,
        pastYearMessage,
        currentYear,
        yearFromDate,
        entryYear,
        settlementYear,
        collectDeltas,
        addUsageUpdates,
        applyLocal,
        addApprovalResetUpdates
    };
})();
