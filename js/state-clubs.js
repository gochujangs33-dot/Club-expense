// ═══════════════════════════════════════════════════════════════════════
// js/state-clubs.js — AppState: 클럽 레지스트리 · 연도별 예산 · 클럽 이력 조회 · 사용 예산 계산 (v1.7.115 app.js에서 분리)
//  app.js 의 AppState 객체에 Object.assign 으로 메서드를 붙인다. 메서드 본문은 app.js 시절과 동일하다.
//  index.html 에서 app.js 바로 뒤, js/directory.js 앞에 로드된다 (명부 모듈의 덮어쓰기 순서 유지).
// ═══════════════════════════════════════════════════════════════════════

Object.assign(AppState, {
    // Firebase 인증·권한 리스너·공유 명부 로더는 js/auth-firebase.js 로 분리됨 (v1.7.69)

    // ── 클럽 레지스트리 (연도별 분리 관리: yearlyClubRegistry/{연도} + 올해 기준 clubRegistry 병행 동기화) ──────────────
    getActiveQueryYear() {
        const realY = new Date().getFullYear();
        const raw = (typeof window !== 'undefined' && window._selectedQueryYear)
            ? window._selectedQueryYear
            : (typeof _selectedQueryYear !== 'undefined' ? _selectedQueryYear : '');
        if (raw && raw !== 'ALL') {
            return parseInt(raw, 10) || realY;
        }
        return realY;
    },

    getClubRegistryForYear(year = null) {
        const realY = new Date().getFullYear();
        const targetY = Number(year) || this.getActiveQueryYear();
        const yKey = String(targetY);
        if (this.yearlyClubRegistry && this.yearlyClubRegistry[yKey] && typeof this.yearlyClubRegistry[yKey] === 'object') {
            return JSON.parse(JSON.stringify(this.yearlyClubRegistry[yKey]));
        }
        let base = (this.yearlyClubRegistry && this.yearlyClubRegistry[String(realY)]) || this._baseClubRegistry || {};
        if (Object.keys(base).length === 0 && this.yearlyClubRegistry) {
            const latestPrevYear = Object.keys(this.yearlyClubRegistry)
                .map(k => Number(k))
                .filter(y => !Number.isNaN(y) && y < targetY)
                .sort((a, b) => b - a)[0];
            if (latestPrevYear !== undefined) {
                base = this.yearlyClubRegistry[String(latestPrevYear)] || {};
            }
        }
        // 연도별 저장을 시작한 뒤 새해 스냅샷이 아직 없으면 작년 사용액과 일회 승인은 승계하지 않는다.
        // 연도 분리 도입 전 공용 레지스트리는 2026년 자료다.
        if (targetY === realY && realY <= 2026) {
            return JSON.parse(JSON.stringify(base));
        }
        const cloned = {};
        Object.entries(base).forEach(([cid, c]) => {
            if (!c) return;
            const usage = this._yearUsage?.[targetY]?.[cid];
            cloned[cid] = {
                ...c,
                priorUsed: 0,
                usedBudget: usage?.usedBudget || 0,
                prizeUsed: usage?.prizeUsed || 0,
                allowOverLimitSupport: false,
                allowFacilityFullBudget: false
            };
        });
        return cloned;
    },

    getClubTotalBudgetForYear(year = null) {
        const realY = new Date().getFullYear();
        const targetY = Number(year) || this.getActiveQueryYear();
        const yKey = String(targetY);
        if (this.yearlyClubTotalBudget && this.yearlyClubTotalBudget[yKey] !== undefined) {
            return Number(this.yearlyClubTotalBudget[yKey]) || 0;
        }
        if (this.yearlyClubTotalBudget && this.yearlyClubTotalBudget[String(realY)] !== undefined) {
            return Number(this.yearlyClubTotalBudget[String(realY)]) || 0;
        }
        return Number(this._baseClubTotalBudget) || 0;
    },

    syncActiveClubStateForQueryYear(isInitial = false) {
        const targetY = this.getActiveQueryYear();
        this.clubRegistry = this.getClubRegistryForYear(targetY);
        this.clubTotalBudget = this.getClubTotalBudgetForYear(targetY);
        if (this.clubId && this.clubRegistry[this.clubId]) {
            const regEntry = this.clubRegistry[this.clubId];
            this.previousPrizeTotal = regEntry.prizeUsed || 0;
            let changed = false;
            if (regEntry.name && regEntry.name !== this.clubName) {
                const prevName = this.clubName;
                this.clubName = regEntry.name;
                if (this.settlementHistory) {
                    this.settlementHistory.forEach(entry => {
                        if (entry && ((entry.clubId && entry.clubId === this.clubId) || (!entry.clubId && entry.clubName === prevName))) {
                            entry.clubName = regEntry.name;
                        }
                    });
                }
                changed = true;
            }
            if (regEntry.budget !== undefined && regEntry.budget !== this.annualBudget) {
                this.annualBudget = regEntry.budget;
                changed = true;
            }
            if (changed) this.save();
        } else if (this.clubId && !isInitial && targetY === new Date().getFullYear()) {
            this.clubName = '';
            this.clubId = '';
            this.save();
            if (typeof window.showClubNotFoundModal === 'function') window.showClubNotFoundModal();
        }
        if (typeof window._onClubRegistryUpdate === 'function') window._onClubRegistryUpdate();
        if (typeof window._onClubTotalBudgetUpdate === 'function') window._onClubTotalBudgetUpdate();
    },

    _buildYearlyClubUpdates(updates, clubId, valueOrNull, field = null, year = null) {
        const realY = new Date().getFullYear();
        const targetY = Number(year) || this.getActiveQueryYear();
        const yKey = String(targetY);
        const hasYearlyNode = Boolean(this.yearlyClubRegistry && this.yearlyClubRegistry[yKey]);

        // 로컬 yearlyClubRegistry 캐시도 즉시 동기화
        if (!this.yearlyClubRegistry) this.yearlyClubRegistry = {};
        this.yearlyClubRegistry[yKey] = JSON.parse(JSON.stringify(this.clubRegistry || {}));

        if (!hasYearlyNode) {
            // 해당 연도(예: 2027년) 첫 변경 시, 변경이 반영된 전체 스냅샷을 yearlyClubRegistry/{연도}에 독립 저장
            updates[`yearlyClubRegistry/${yKey}`] = this.yearlyClubRegistry[yKey];
        } else if (field) {
            updates[`yearlyClubRegistry/${yKey}/${clubId}/${field}`] = valueOrNull;
        } else {
            updates[`yearlyClubRegistry/${yKey}/${clubId}`] = valueOrNull;
        }

        // 실제 올해(예: 2026년) 변경일 때만 기존 공용 clubRegistry 경로도 함께 동기화 (타 연도 변경 시 올해 데이터 100% 보존)
        if (targetY === realY) {
            if (field) {
                updates[`clubRegistry/${clubId}/${field}`] = valueOrNull;
            } else {
                updates[`clubRegistry/${clubId}`] = valueOrNull;
            }
        }
    },

    // loadClubRegistry / saveClubRegistry / loadGlobalSettings / saveEmailWebhookUrl / saveCustomNoteOptions 는 js/auth-firebase.js 로 분리됨 (v1.7.69)

    // 연도별 정산 구간·비율 설정(getRulesForYear / saveGlobalRules / updateRules / resetRules)은 js/rules-manager.js 로 분리됨 (v1.7.70)

    async saveClubTotalBudget(value) {
        const targetY = this.getActiveQueryYear();
        if (ClubRegions.active === 'dongtan' && this.firebaseDb && ClubRegions.canSetTotal()) {
            const cap = (await ClubRegions.raw.ref('national/years/' + targetY + '/dongtanLimit').once('value')).val();
            if (targetY !== this.getActiveQueryYear()) {
                showAlertModal('조회 연도가 바뀌었습니다. 연도와 금액을 다시 확인해 주세요.');
                return false;
            }
            if (cap != null && value > cap) {
                showAlertModal(targetY + '년 동탄에 배정 가능한 최대 금액은 ' + SettlementCalculator.formatCurrency(cap) +
                    '입니다. 전국 현황·예산에서 총예산이나 다른 지역 배정액을 먼저 조정해 주세요.');
                return false;
            }
        }
        if (!Number.isSafeInteger(value) || !ClubRegions.canSetTotal() || value < Object.values(this.clubRegistry).reduce((s,c)=>s+(c.budget||0),0)) {
            showAlertModal('총예산 변경 권한 또는 이미 배정한 금액을 확인해 주세요.');
            return Promise.resolve(false);
        }
        const previousValue = this.clubTotalBudget || 0;
        const hadYearlyBudget = this.yearlyClubTotalBudget && Object.hasOwn(this.yearlyClubTotalBudget, String(targetY));
        this.clubTotalBudget = Math.max(0, value || 0);
        if (!this.yearlyClubTotalBudget) this.yearlyClubTotalBudget = {};
        this.yearlyClubTotalBudget[String(targetY)] = this.clubTotalBudget;
        if (hadYearlyBudget && previousValue === this.clubTotalBudget) return Promise.resolve(true);
        if (this.firebaseDb) {
            const updates = { [`yearlyClubTotalBudget/${targetY}`]: this.clubTotalBudget };
            if (targetY === new Date().getFullYear()) {
                updates['clubTotalBudget'] = this.clubTotalBudget;
            }
            this.appendAuditUpdate(updates, {
                action: 'UPDATE',
                targetType: '금액 수정 (총 예산)',
                targetLabel: `${targetY}년 총 클럽비용`,
                summary: `${targetY}년 총 클럽 예산 금액 수정: ${SettlementCalculator.formatCurrency(previousValue)} → ${SettlementCalculator.formatCurrency(this.clubTotalBudget)}`,
                details: { 적용연도: `${targetY}년`, 이전금액: previousValue, 변경금액: this.clubTotalBudget }
            });
            return this.firebaseDb.ref().update(updates)
                .then(() => true)
                .catch(err => {
                    if (hadYearlyBudget) this.yearlyClubTotalBudget[String(targetY)] = previousValue;
                    else delete this.yearlyClubTotalBudget[String(targetY)];
                    this.clubTotalBudget = previousValue;
                    window.reportSaveFailure?.('지역 예산 저장',err);
                    throw err;
                });
        }
        return Promise.resolve();
    },

    addOrUpdateClub(clubId, name, budget, priorUsed, prizeUsed) {
        if (!ClubRegions.canAllocate(clubId,budget)) return false;
        const hadExisting = !!this.clubRegistry[clubId];
        const existing = this.clubRegistry[clubId] || {};
        const previous = { ...existing };
        this.clubRegistry[clubId] = {
            name: name.trim(),
            ...(existing.closed ? {closed:true} : {}),
            budget: Math.max(0, budget || 0),
            priorUsed: Math.max(0, priorUsed || 0),
            prizeUsed: prizeUsed !== undefined ? Math.max(0, prizeUsed) : (existing.prizeUsed || 0),
            usedBudget: existing.usedBudget || 0,
            // 관리자 차트의 클럽 고유 색상 — 이름·예산 수정 시에도 유지
            chartColor: existing.chartColor || '',
            // 인당 85,000원 초과 지원 승인 여부(관리자 전용 토글) — 이름/예산 수정 시 유실되지 않도록 보존
            allowOverLimitSupport: existing.allowOverLimitSupport || false,
            // 시설·장비 1회 배정(잔여) 예산 전액 사용 승인 여부 — 이름/예산 수정 시 유실되지 않도록 보존
            allowFacilityFullBudget: existing.allowFacilityFullBudget || false,
            // 클럽별 정회원 명단 — 이름/예산 수정 시 유실되지 않도록 보존
            regularMembers: Array.isArray(existing.regularMembers) ? existing.regularMembers : []
        };
        if (this.firebaseDb) {
            const targetY = this.getActiveQueryYear();
            const updates = {};
            this._buildYearlyClubUpdates(updates, clubId, this.clubRegistry[clubId], null, targetY);
            const changes = [];
            const nameChanged = hadExisting && previous.name !== this.clubRegistry[clubId].name;
            const budgetChanged = hadExisting && (previous.budget || 0) !== this.clubRegistry[clubId].budget;
            if (nameChanged) changes.push(`이름 '${previous.name || '-'}' → '${this.clubRegistry[clubId].name}'`);
            if (budgetChanged) changes.push(`배정예산 ${SettlementCalculator.formatCurrency(previous.budget || 0)} → ${SettlementCalculator.formatCurrency(this.clubRegistry[clubId].budget)}`);

            let targetType = '클럽 등록';
            if (hadExisting) {
                if (nameChanged && budgetChanged) targetType = '클럽명 및 금액 수정';
                else if (nameChanged) targetType = '클럽명 변경';
                else if (budgetChanged) targetType = '금액 수정 (클럽 예산)';
                else targetType = '클럽 정보 수정';
            }

            this.appendAuditUpdate(updates, {
                action: hadExisting ? 'UPDATE' : 'CREATE',
                targetType,
                targetId: clubId,
                targetLabel: this.clubRegistry[clubId].name,
                summary: hadExisting
                    ? `클럽 '${this.clubRegistry[clubId].name}' ${targetType}${changes.length ? ` (${changes.join(', ')})` : ''}`
                    : `신규 클럽 '${this.clubRegistry[clubId].name}' 등록 (배정 예산: ${SettlementCalculator.formatCurrency(this.clubRegistry[clubId].budget)})`,
                clubId,
                clubName: this.clubRegistry[clubId].name,
                details: {
                    이전이름: previous.name || '-',
                    변경이름: this.clubRegistry[clubId].name,
                    이전예산: previous.budget || 0,
                    변경예산: this.clubRegistry[clubId].budget,
                    이전기존사용액: previous.priorUsed || 0,
                    변경기존사용액: this.clubRegistry[clubId].priorUsed
                }
            });
            this.firebaseDb.ref().update(updates).catch(err => {
                if(hadExisting)this.clubRegistry[clubId]=previous;
                else delete this.clubRegistry[clubId];
                window.reportSaveFailure?.('클럽 저장',err);
            });
        }
    },

    // 관리자 전용 추가 배정 — 일반 예산 수정과 구분하고 잔여금 산정 근거까지 한 로그에 남긴다.
    addClubBudgetAllocation(clubId, addAmount) {
        const club = this.clubRegistry[clubId];
        const allocation = Math.max(0, Number(addAmount) || 0);
        if (!club || allocation <= 0) return Promise.resolve(false);

        const previousBudget = Math.max(0, Number(club.budget) || 0);
        const priorUsed = Math.max(0, Number(club.priorUsed) || 0);
        const usedBudget = Math.max(0, Number(club.usedBudget) || 0);
        const totalBudget = previousBudget + allocation;
        if (!ClubRegions.canAllocate(clubId,totalBudget)) return Promise.resolve(false);
        const remainingBudget = totalBudget - priorUsed - usedBudget;
        const clubName = club.name || '이름 없는 클럽';

        this.clubRegistry[clubId] = { ...club, budget: totalBudget };
        if (!this.firebaseDb) return Promise.resolve(true);

        const targetY = this.getActiveQueryYear();
        const updates = {};
        this._buildYearlyClubUpdates(updates, clubId, this.clubRegistry[clubId], null, targetY);
        this.appendAuditUpdate(updates, {
            action: 'UPDATE',
            targetType: '추가 배정',
            targetId: clubId,
            targetLabel: clubName,
            summary: `클럽 '${clubName}' 추가 배정: +${SettlementCalculator.formatCurrency(allocation)} (총 ${SettlementCalculator.formatCurrency(totalBudget)}, 잔여 ${SettlementCalculator.formatCurrency(remainingBudget)})`,
            clubId,
            clubName,
            details: {
                '기존 배정 금액': previousBudget,
                '추가 배정 금액': allocation,
                '총 배정 금액': totalBudget,
                '확정 지원금 누적': usedBudget,
                '추가 배정 후 잔여금': remainingBudget
            }
        });
        return this.firebaseDb.ref().update(updates)
            .then(() => true)
            .catch(err => {
                this.clubRegistry[clubId] = club;
                console.error('클럽 추가 배정 저장 실패:', err);
                return false;
            });
    },

    // 관리자 전용 잔여 예산 이동 (v1.7.163) — 보내는 클럽 배정 예산 -금액, 받는 클럽 배정 예산 +금액을 한 번에 원자 저장.
    // maxAmount: 화면에 표시된 보내는 클럽의 잔여 예산(조회 연도 기준). 이 금액을 넘는 이동은 거부한다.
    transferClubBudget(fromClubId, toClubId, amount, maxAmount) {
        const fromClub = this.clubRegistry[fromClubId];
        const toClub = this.clubRegistry[toClubId];
        const transfer = Math.floor(Math.max(0, Number(amount) || 0));
        const cap = Math.floor(Math.max(0, Number(maxAmount) || 0));
        if (!fromClub || !toClub || fromClubId === toClubId || transfer <= 0 || transfer > cap) {
            return Promise.resolve(false);
        }

        const fromBefore = Math.max(0, Number(fromClub.budget) || 0);
        const toBefore = Math.max(0, Number(toClub.budget) || 0);
        const fromAfter = fromBefore - transfer;
        const toAfter = toBefore + transfer;
        const fromName = fromClub.name || '이름 없는 클럽';
        const toName = toClub.name || '이름 없는 클럽';

        this.clubRegistry[fromClubId] = { ...fromClub, budget: fromAfter };
        this.clubRegistry[toClubId] = { ...toClub, budget: toAfter };
        if (!this.firebaseDb) return Promise.resolve(true);

        const targetY = this.getActiveQueryYear();
        const updates = {};
        this._buildYearlyClubUpdates(updates, fromClubId, this.clubRegistry[fromClubId], null, targetY);
        this._buildYearlyClubUpdates(updates, toClubId, this.clubRegistry[toClubId], null, targetY);
        // 그 해 연도 스냅샷을 통째로 새로 쓰는 경우, 같은 연도의 하위 경로 쓰기와 겹치면 Firebase 가 거부하므로 정리
        const yearRoot = `yearlyClubRegistry/${targetY}`;
        if (Object.prototype.hasOwnProperty.call(updates, yearRoot)) {
            Object.keys(updates).forEach(key => { if (key.startsWith(`${yearRoot}/`)) delete updates[key]; });
        }
        const fmt = v => SettlementCalculator.formatCurrency(v);
        this.appendAuditUpdate(updates, {
            action: 'UPDATE',
            targetType: '잔여 예산 이동',
            targetId: fromClubId,
            targetLabel: `${fromName} → ${toName}`,
            summary: `클럽 '${fromName}' 잔여 예산 ${fmt(transfer)}을 '${toName}'(으)로 이동 (${fromName} 배정 ${fmt(fromBefore)} → ${fmt(fromAfter)}, ${toName} 배정 ${fmt(toBefore)} → ${fmt(toAfter)})`,
            clubId: fromClubId,
            clubName: fromName,
            details: {
                '보내는 클럽': fromName,
                '받는 클럽': toName,
                '이동 금액': transfer,
                '이동 전 잔여 예산': cap,
                '보내는 클럽 배정 (전→후)': `${fmt(fromBefore)} → ${fmt(fromAfter)}`,
                '받는 클럽 배정 (전→후)': `${fmt(toBefore)} → ${fmt(toAfter)}`,
                '기준 연도': targetY
            }
        });
        return this.firebaseDb.ref().update(updates)
            .then(() => true)
            .catch(err => {
                this.clubRegistry[fromClubId] = fromClub;
                this.clubRegistry[toClubId] = toClub;
                console.error('클럽 잔여 예산 이동 저장 실패:', err);
                window.reportSaveFailure?.('클럽 잔여 예산 이동', err);
                return false;
            });
    },

    // 관리자 전용: 이 클럽의 인당 85,000원 초과 지원 승인 여부 토글 (다른 필드는 건드리지 않음)
    setClubOverLimitApproval(clubId, allowed) {
        if (!this.clubRegistry[clubId]) return;
        const clubName = this.clubRegistry[clubId].name || '';
        this.clubRegistry[clubId].allowOverLimitSupport = !!allowed;
        if (this.firebaseDb) {
            const updates = {};
            this._buildYearlyClubUpdates(updates, clubId, !!allowed, 'allowOverLimitSupport');
            this.appendAuditUpdate(updates, {
                action: 'UPDATE',
                targetType: '85k 승인',
                targetId: clubId,
                targetLabel: clubName,
                summary: `클럽 '${clubName}' 인당 85,000원 초과 지원 1회 ${allowed ? '승인' : '승인 취소'}`,
                clubId,
                clubName,
                details: {
                    승인여부: allowed ? '85k 승인' : '85k 미승인',
                    설명: allowed ? '다음 정산 1건에 한해 인당 85,000원 초과 지원 허용' : '초과 지원 승인 취소'
                }
            });
            this.firebaseDb.ref().update(updates).catch(err => console.error("승인 설정 저장 실패:", err));
        }
    },

    // 관리자 전용: 이 클럽의 시설·장비 이용료 1회 배정(잔여) 예산 전액 사용 승인 여부 토글
    setClubFacilityFullBudgetApproval(clubId, allowed) {
        if (!this.clubRegistry[clubId]) return;
        const clubName = this.clubRegistry[clubId].name || '';
        this.clubRegistry[clubId].allowFacilityFullBudget = !!allowed;
        if (this.firebaseDb) {
            const updates = {};
            this._buildYearlyClubUpdates(updates, clubId, !!allowed, 'allowFacilityFullBudget');
            this.appendAuditUpdate(updates, {
                action: 'UPDATE',
                targetType: '시설비 전액 승인',
                targetId: clubId,
                targetLabel: clubName,
                summary: `클럽 '${clubName}' 시설·장비 배정예산 전액 1회 ${allowed ? '승인' : '승인 취소'}`,
                clubId,
                clubName,
                details: {
                    승인여부: allowed ? '시설 장비 승인' : '시설 장비 미승인',
                    설명: allowed ? '다음 정산 1건에 한해 시설·장비 이용료를 잔여 예산 전액까지 법인카드 사용 허용 (초과분 개인카드)' : '시설비 전액 승인 취소'
                }
            });
            this.firebaseDb.ref().update(updates).catch(err => console.error("시설비 전액 승인 저장 실패:", err));
        }
    },

    // 관리자 전용: 모든 차트에서 공통으로 사용할 클럽 고유 색상 저장
    setClubChartColor(clubId, color) {
        const club = this.clubRegistry[clubId];
        const normalized = /^#[0-9a-f]{6}$/i.test(String(color || '')) ? String(color).toLowerCase() : '';
        if (!club || !normalized || club.chartColor === normalized) return Promise.resolve(false);
        const previousColor = club.chartColor || '';
        club.chartColor = normalized;
        if (!this.firebaseDb) return Promise.resolve(true);
        const updates = {};
        this._buildYearlyClubUpdates(updates, clubId, normalized, 'chartColor');
        this.appendAuditUpdate(updates, {
            action: 'UPDATE',
            targetType: '클럽 차트 색상',
            targetId: clubId,
            targetLabel: club.name || '',
            summary: `클럽 '${club.name || clubId}'의 차트 색상을 ${normalized}로 수정`,
            clubId,
            clubName: club.name || '',
            details: { 이전색상: previousColor || '자동', 변경색상: normalized }
        });
        return this.firebaseDb.ref().update(updates)
            .then(() => true)
            .catch(err => {
                club.chartColor = previousColor;
                console.error('클럽 차트 색상 저장 실패:', err);
                throw err;
            });
    },

    async setClubClosed(clubId, closed) {
        const club=this.clubRegistry[clubId],year=this.getActiveQueryYear();
        if(!club || !ClubRegions.canBudget() || !this.firebaseDb)return;
        if(year!==new Date().getFullYear())return showAlertModal('올해 클럽만 변경할 수 있습니다.');
        try{
            const version=await ClubYearLedger.revision(this.firebaseDb);
            const updates={[`clubRegistry/${clubId}/closed`]:closed};
            if(this.yearlyClubRegistry?.[year]?.[clubId])updates[`yearlyClubRegistry/${year}/${clubId}/closed`]=closed;
            this.appendAuditUpdate(updates,{action:'UPDATE',targetType:'클럽',targetId:clubId,
                clubId,clubName:club.name,summary:club.name+' '+(closed?'운영 종료':'운영 재개')});
            await ClubYearLedger.commit(this.firebaseDb,version,updates);
        }catch(e){window.reportSaveFailure?.('클럽 운영 상태',e)}
    },

    _autoDeduplicateClubs() {
        const registry = this.clubRegistry;
        const groups = {};
        for (const [id, club] of Object.entries(registry)) {
            const key = (club.name || '').trim().toLowerCase();
            if (!key) continue;
            if (!groups[key]) groups[key] = [];
            groups[key].push({ id, club });
        }
        const toRemove = {};
        for (const group of Object.values(groups)) {
            if (group.length <= 1) continue;
            // 예산 큰 것 유지, 같으면 ID가 작은(오래된) 것 유지
            group.sort((a, b) => (b.club.budget || 0) - (a.club.budget || 0) || a.id.localeCompare(b.id));
            const [, ...remove] = group;
            for (const { id } of remove) {
                delete this.clubRegistry[id];
                toRemove[id] = null; // Firebase multi-path update용
            }
        }
        // 단 한 번의 update() 호출로 모든 중복 삭제 → 리스너 재호출 1회로 제한 (깜빡임 방지)
        if (Object.keys(toRemove).length > 0 && this.firebaseDb) {
            const rootUpdates = {};
            Object.entries(toRemove).forEach(([id, value]) => { rootUpdates[`clubRegistry/${id}`] = value; });
            this.appendAuditUpdate(rootUpdates, {
                action: 'DELETE',
                targetType: '중복 클럽 자동 정리',
                targetLabel: `중복 클럽 ${Object.keys(toRemove).length}개`,
                summary: `시스템이 중복 클럽 ${Object.keys(toRemove).length}개 자동 삭제`,
                details: { 삭제클럽수: Object.keys(toRemove).length }
            }, { pin: 'system', name: '시스템 자동 정리', role: '시스템' });
            this.firebaseDb.ref().update(rootUpdates).catch(err => window.reportSaveFailure?.('중복 클럽 자동 정리', err, { notify: false }));
        }
    },

    // 클럽명 변경 시 globalHistory + 모든 유저 settlementHistory의 clubName 일괄 갱신
    async renameClubInHistory(clubId, oldName, newName) {
        if (!this.firebaseDb || !oldName || !newName || oldName === newName) return;
        try {
            const updates = {};

            // globalHistory 갱신 (관리자 이력 탭 기준)
            const histSnap = await this.firebaseDb.ref('globalHistory').once('value');
            histSnap.forEach(child => {
                const entry = child.val();
                if (!entry) return;
                const matchById = clubId && entry.clubId === clubId;
                const matchByName = !entry.clubId && entry.clubName === oldName;
                if (matchById || matchByName) {
                    updates[`globalHistory/${child.key}/clubName`] = newName;
                    if (clubId && !entry.clubId) updates[`globalHistory/${child.key}/clubId`] = clubId;
                }
            });

            // 각 유저의 개인 settlementHistory 갱신
            const pins = new Set(Object.values(histSnap.val()||{}).map(e=>e?.creatorPin).filter(k=>k&&k!=='000000'));
            await Promise.all([...pins].map(async key => {
                const snap = await this.firebaseDb.ref('settlements/'+key+'/settlementHistory').once('value');
                const pinData = {settlementHistory:snap.val()};
                if (!pinData || !Array.isArray(pinData.settlementHistory)) return;
                pinData.settlementHistory.forEach((entry, idx) => {
                    if (!entry) return;
                    const matchById = clubId && entry.clubId === clubId;
                    const matchByName = !entry.clubId && entry.clubName === oldName;
                    if (matchById || matchByName) {
                        updates[`settlements/${key}/settlementHistory/${idx}/clubName`] = newName;
                        if (clubId && !entry.clubId) updates[`settlements/${key}/settlementHistory/${idx}/clubId`] = clubId;
                    }
                });
            }));

            if (Object.keys(updates).length > 0) {
                await this.firebaseDb.ref().update(updates);
                console.log(`클럽명 이력 갱신: "${oldName}" → "${newName}" (${Object.keys(updates).length}건)`);
            }
        } catch (err) {
            console.error('클럽명 이력 갱신 실패:', err);
        }
    },

    // 현재 정산할 클럽이 실제로 선택되어 있는지 여부 ("클럽을 선택하세요" 미선택 상태는 false)
    hasSelectedClub() {
        if (this.clubId && this.clubRegistry && this.clubRegistry[this.clubId]) {
            return true;
        }
        const name = (this.clubName || '').trim();
        return Boolean(name && name !== '클럽을 선택하세요');
    },

    // 선택된 클럽의 배정 예산을 현재 사용자의 "올해 클럽 지원 총예산"에 동기화
    // 클럽 레지스트리에서 현재 선택 클럽의 예산을 직접 조회 (항상 관리자 설정값 기준)
    getClubBudget() {
        if (!this.hasSelectedClub()) return 0;
        // 정산 날짜 연도의 관리자 배정 예산 (v1.7.159) — 작년 날짜로 정산하면 작년 배정 예산과 비교
        const club = this._getClubRegistryEntryForYear(ClubYearLedger.settlementYear());
        return club ? (club.budget || 0) : 0;
    },

    // 지정 연도의 클럽 레지스트리에서 현재 선택 클럽 항목 조회 (clubId 우선, 없으면 클럽명)
    // 조회 연도와 같으면 화면용 clubRegistry, 다르면 그 연도 레지스트리(yearlyClubRegistry 기준)를 사용
    _getClubRegistryEntryForYear(year) {
        const registry = (Number(year) === this.getActiveQueryYear())
            ? (this.clubRegistry || {})
            : (this.getClubRegistryForYear(year) || {});
        if (this.clubId && registry[this.clubId]) return registry[this.clubId];
        if (this.clubName) {
            return Object.values(registry).find(c => c && c.name === this.clubName) || null;
        }
        return null;
    },

    // 현재/조회 연도 내 이 클럽의 정산 이력 합산으로 실제 사용금액 계산
    getClubUsedBudget() {
        if (!this.hasSelectedClub()) return 0;
        const currentYear = new Date().getFullYear();
        // 기준 연도 = 지금 입력 중인 정산의 정산 날짜 연도 (v1.7.159) — getClubBudget() 과 같은 연도
        // (예전에는 상단 조회 연도를 써서, 조회 연도와 정산 날짜 연도가 다르면 다른 해 예산·사용액이 섞였음)
        const activeYear = ClubYearLedger.settlementYear();
        const regEntry = this._getClubRegistryEntryForYear(activeYear);
        const isRealCurrentYear = activeYear === currentYear;
        const priorUsed = (isRealCurrentYear && regEntry) ? (regEntry.priorUsed || 0) : 0;

        // clubHistory(전체 사용자 이력)가 로드돼 있으면 우선 사용 — 없으면 개인 이력으로 fallback
        const useClubHistory = this.clubHistory.length > 0;
        const historySource = useClubHistory ? this.clubHistory : (this.settlementHistory || []);
        const fromHistory = historySource
            .filter(e => {
                if (!e) return false;
                // 연도 판정은 관리자 화면과 같은 getHistoryEntryYear (정산일 우선) — date 필드가 없는 이력도 포함 (v1.7.159)
                if (getHistoryEntryYear(e) !== activeYear) return false;
                // clubHistory는 이미 현재 클럽 기준으로 필터됨
                if (useClubHistory) return true;
                if (this.clubId) return e.clubId === this.clubId || e.clubName === this.clubName;
                return e.clubName === this.clubName;
            })
            .reduce((sum, e) => sum + (e.finalSupportAmount || 0), 0);

        // Firebase 동기화값은 clubHistory(globalHistory)가 아직 로드되지 않았을 때만 보조로 사용
        const firebaseUsed = (isRealCurrentYear && regEntry && regEntry.usedBudget) ? regEntry.usedBudget : 0;

        let used = priorUsed + (useClubHistory ? fromHistory : Math.max(fromHistory, firebaseUsed));

        // 이력 수정 모드: 지금 수정 중인 이 이력 자신이 원래 기여했던 지원금은 "이미 사용한 금액"에서 제외
        // — 그래야 잔여예산이 "이 이력을 뺀 나머지 + 지금 새로 입력 중인 금액" 기준으로 정확히 계산됨
        // (제외하지 않으면 이 이력 자신과 비교되어 잔여예산이 실제보다 작게 표시/차단됨)
        // v1.7.159: 원본 이력이 기준 연도에 속할 때만 제외 — 다른 해 이력은 애초에 위 합계에 없으므로
        // 빼면 잔여 예산이 실제보다 크게 보인다
        if (this.editingHistoryId) {
            const original = this._editingHistoryOriginal;
            const originalInThisYear = !original || getHistoryEntryYear(original) === activeYear;
            if (originalInThisYear) {
                used = Math.max(0, used - (this._editingOriginalSupport || 0));
            }
        }
        return used;
    },

    // 클럽별 정회원 명단 조회/저장은 js/regular-members.js 에서 AppState.getRegularMembersForYear / setClubRegularMembers 로 주입됨 (v1.7.63)

    // globalHistory에서 현재 클럽(또는 미선택 시 전체 클럽)의 유효 이력 로드 (관리자 페이지와 100% 동일 기준)
    async loadClubHistory() {
        const currentClubId = this.clubId;
        const currentClubName = this.clubName;
        if (!this.firebaseDb || !this.isLoggedIn) {
            this.clubHistory = (currentClubId || currentClubName)
                ? (this.settlementHistory || []).filter(e => historyMatchesClub(e, currentClubId, currentClubName))
                : [...(this.settlementHistory || [])];
            return;
        }
        try {
            const version = await ClubYearLedger.revision(this.firebaseDb);
            const [histSnap, deletedSnap] = await Promise.all([
                this.firebaseDb.ref('globalHistory').once('value'),
                this.firebaseDb.ref('deletedHistoryIds').once('value')
            ]);
            if (this.clubId !== currentClubId || this.clubName !== currentClubName || !this.isLoggedIn) return;
            const delMap = deletedSnap.val() || {};
            const validGlobal = extractValidGlobalHistory(histSnap.val() || {}, delMap, this.firebaseDb);
            this.rememberYearUsage(validGlobal);

            // 개인 로컬 이력에서도 삭제된 항목이 남아 있지 않도록 정리
            if (Array.isArray(this.settlementHistory) && this.settlementHistory.length > 0) {
                this.settlementHistory = this.settlementHistory.filter(e => e && !delMap[String(e.id)]);
            }

            const allHistory = (currentClubId || currentClubName)
                ? validGlobal.filter(entry => historyMatchesClub(entry, currentClubId, currentClubName))
                : validGlobal;
            allHistory.sort(compareHistoryEntriesNewestFirst);
            this.clubHistory = allHistory;

            if ((!currentClubId && !currentClubName) || this.getActiveQueryYear() !== new Date().getFullYear()) return;

            // 올해 이력 기준 상품비 및 usedBudget 정합성 동기화
            const currentYear = new Date().getFullYear();
            const currentYearClubEntries = allHistory.filter(entry => getHistoryEntryYear(entry) === currentYear);
            const historyPrizeTotal = currentYearClubEntries
                .reduce((sum, entry) => sum + getHistoryPrizeCost(entry), 0);
            const historySupportTotal = currentYearClubEntries
                .reduce((sum, entry) => sum + Math.max(0, parseAmount(entry.finalSupportAmount)), 0);
            const registryPair = currentClubId && this.clubRegistry[currentClubId]
                ? [currentClubId, this.clubRegistry[currentClubId]]
                : Object.entries(this.clubRegistry || {}).find(([, club]) => club && club.name === currentClubName);
            if (registryPair) {
                const [registryClubId, registryClub] = registryPair;
                const shared = this._baseClubRegistry?.[registryClubId] || registryClub;
                const registryPrizeUsed = Math.max(0, parseAmount(shared.prizeUsed));
                const syncUpdates = {};
                if (historyPrizeTotal !== registryPrizeUsed || historyPrizeTotal !== (registryClub.prizeUsed || 0)) {
                    registryClub.prizeUsed = historyPrizeTotal;
                    this.previousPrizeTotal = historyPrizeTotal;
                    syncUpdates[`clubRegistry/${registryClubId}/prizeUsed`] = historyPrizeTotal;
                    if (this.yearlyClubRegistry && this.yearlyClubRegistry[currentYear] && this.yearlyClubRegistry[currentYear][registryClubId]) {
                        this.yearlyClubRegistry[currentYear][registryClubId].prizeUsed = historyPrizeTotal;
                        syncUpdates[`yearlyClubRegistry/${currentYear}/${registryClubId}/prizeUsed`] = historyPrizeTotal;
                    }
                } else {
                    this.previousPrizeTotal = registryPrizeUsed;
                }
                const registryUsedBudget = Math.max(0, parseAmount(shared.usedBudget));
                if (historySupportTotal !== registryUsedBudget || historySupportTotal !== (registryClub.usedBudget || 0)) {
                    registryClub.usedBudget = historySupportTotal;
                    syncUpdates[`clubRegistry/${registryClubId}/usedBudget`] = historySupportTotal;
                    if (this.yearlyClubRegistry && this.yearlyClubRegistry[currentYear] && this.yearlyClubRegistry[currentYear][registryClubId]) {
                        this.yearlyClubRegistry[currentYear][registryClubId].usedBudget = historySupportTotal;
                        syncUpdates[`yearlyClubRegistry/${currentYear}/${registryClubId}/usedBudget`] = historySupportTotal;
                    }
                }
                if (Object.keys(syncUpdates).length > 0) {
                    ClubYearLedger.commit(this.firebaseDb, version, syncUpdates).catch(err => window.reportSaveFailure?.('클럽 사용 예산 동기화', err, { notify: false }));
                }
            }
        } catch {
            if (this.clubId !== currentClubId || this.clubName !== currentClubName || !this.isLoggedIn) return;
            this.clubHistory = (currentClubId || currentClubName)
                ? (this.settlementHistory || []).filter(e => historyMatchesClub(e, currentClubId, currentClubName))
                : [...(this.settlementHistory || [])];
        }
    },

    rememberYearUsage(entries) {
        const year = new Date().getFullYear();
        if (this.yearlyClubRegistry?.[year]) return;
        const usage = Object.create(null);
        for (const entry of entries) {
            if (getHistoryEntryYear(entry) !== year) continue;
            const id = entry.clubId || Object.keys(this._baseClubRegistry || {}).find(k => this._baseClubRegistry[k].name === entry.clubName);
            if (!id) continue;
            const row = usage[id] ||= { usedBudget:0, prizeUsed:0 };
            row.usedBudget += Number(entry.finalSupportAmount || 0);
            row.prizeUsed += getHistoryPrizeCost(entry);
        }
        this._yearUsage = { [year]:usage };
        if (year > 2026 && this.getActiveQueryYear() === year) {
            for (const [id, club] of Object.entries(this.clubRegistry || {})) {
                club.usedBudget = usage[id]?.usedBudget || 0;
                club.prizeUsed = usage[id]?.prizeUsed || 0;
            }
        }
    },

    syncBudgetFromClub(clubName) {
        const club = Object.values(this.clubRegistry).find(c => c.name === clubName);
        if (club) {
            this.annualBudget = club.budget;
            if (this.usedBudget === 0) {
                this.usedBudget = club.priorUsed || 0;
            }
            this.save();
        }
    },
});
