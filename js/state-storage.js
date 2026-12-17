// ═══════════════════════════════════════════════════════════════════════
// js/state-storage.js — AppState: 기기·서버 임시저장(load/save) · 첨부 용량 · 보존 기한 정리 · 명부 검색 보조 (v1.7.115 app.js에서 분리)
//  app.js 의 AppState 객체에 Object.assign 으로 메서드를 붙인다. 메서드 본문은 app.js 시절과 동일하다.
//  index.html 에서 app.js 바로 뒤, js/directory.js 앞에 로드된다 (명부 모듈의 덮어쓰기 순서 유지).
// ═══════════════════════════════════════════════════════════════════════

Object.assign(AppState, {
    // Load initial state if storage exists (optional local storage helper)
    load() {
        const localStorage = window.ClubRegions?.regionStorage() || window.localStorage;
        try {
            this.lastSessionUpdated = Number(localStorage.getItem('club_session_last_updated')) || 0;
            this.lastSessionPin = localStorage.getItem('club_session_pin') || '';
            const savedItems = localStorage.getItem('club_expense_items');
            if (savedItems) {
                const parsed = JSON.parse(savedItems);
                if (Array.isArray(parsed)) this.expenseItems = parsed;
            }
            const savedMemberCount = localStorage.getItem('club_expense_members');
            if (savedMemberCount) {
                this.memberCount = parseInt(savedMemberCount, 10) || 0;
            }
            const savedNonMemberCount = localStorage.getItem('club_expense_non_members');
            if (savedNonMemberCount !== null) {
                this.nonMemberCount = Math.max(0, parseInt(savedNonMemberCount, 10) || 0);
            }
            const savedEventNote = localStorage.getItem('club_expense_event_note');
            if (savedEventNote !== null) {
                this.eventNote = savedEventNote;
            }
            const savedCustomNotes = localStorage.getItem('club_custom_note_options');
            if (savedCustomNotes) {
                try {
                    const parsedNotes = JSON.parse(savedCustomNotes);
                    if (Array.isArray(parsedNotes)) this.customNoteOptions = parsedNotes;
                } catch (_) {}
            }
            // previousPrizeTotal은 clubRegistry.prizeUsed 기준 — localStorage 구버전 값 무시
            // rules는 globalSettings/rules (관리자 설정) 기준 — localStorage 구버전 무시
            const savedAttendees = localStorage.getItem('club_expense_attendees');
            if (savedAttendees) {
                const parsed = JSON.parse(savedAttendees);
                if (Array.isArray(parsed)) {
                    this.attendees = parsed;
                    this.memberCount = this.attendees.length;
                }
            }
            // 전사원 명부는 공유 명부(settlements/000000/directory) 실시간 리스너와 기본 명부 파일만 기준으로 한다.
            // 브라우저에 명부 사본을 남기지 않는다 (0번 데이터 원칙, v1.7.110) — 예전 버전이 남긴 사본은 정리.
            localStorage.removeItem('club_expense_directory');
            // annualBudget → clubRegistry.budget, usedBudget → 동적 계산 — localStorage 구버전 무시
            const savedReportEmail = localStorage.getItem('club_report_email');
            if (savedReportEmail) this.reportEmail = savedReportEmail;
            const savedSaveExcel = localStorage.getItem('club_save_excel_device');
            if (savedSaveExcel !== null) this.saveExcelToDevice = savedSaveExcel !== 'false';
            const savedEventPhotos = localStorage.getItem('club_event_photos');
            if (savedEventPhotos) {
                try { this.eventPhotos = JSON.parse(savedEventPhotos); } catch(_) {}
            } else {
                const legacy = localStorage.getItem('club_event_photo');
                if (legacy) this.eventPhotos = [legacy];
            }
            const savedClubName = localStorage.getItem('club_name');
            if (savedClubName) this.clubName = savedClubName;
            const savedClubId = localStorage.getItem('club_id');
            if (savedClubId) this.clubId = savedClubId;
            const savedHistory = localStorage.getItem('club_settlement_history');
            if (savedHistory) {
                const parsed = JSON.parse(savedHistory);
                if (Array.isArray(parsed)) this.settlementHistory = parsed;
            }
            const savedCountYear = localStorage.getItem('club_directory_count_year');
            this.directoryCountYear = savedCountYear ? parseInt(savedCountYear, 10) : new Date().getFullYear();
        } catch (e) {
            console.error("Local storage load failed:", e);
        }

        this.resetDirectoryCountsIfNewYear();
    },

    // 누적 사원 명부의 "올해 누적 참석 횟수"는 연 단위 카운트 - 새해가 되면 0으로 초기화
    resetDirectoryCountsIfNewYear() {
        const currentYear = new Date().getFullYear();
        if (this.directoryCountYear !== currentYear) {
            const prevYear = this.directoryCountYear;
            Object.keys(this.directory).forEach(name => {
                let entry = this.directory[name];
                if (typeof entry !== 'object') {
                    entry = { id: entry, count: 0 };
                    this.directory[name] = entry;
                }
                if (entry.count > 0) {
                    if (!entry.history) entry.history = {};
                    entry.history[prevYear] = entry.count;
                }
                entry.count = 0;
                // 사번별 카운트(counts)도 함께 0으로 — 합계만 0으로 두면 다음 집계 때 작년 값이 되살아난다 (v1.7.109)
                if (entry.counts && typeof entry.counts === 'object') {
                    Object.keys(entry.counts).forEach(id => { entry.counts[id] = 0; });
                }
            });
            this.directoryCountYear = currentYear;
            localStorage.setItem('club_directory_count_year', currentYear.toString());
            this.save();
        }
    },

    // 전사원 명부는 DB(settlements/000000/directory)에서만 관리한다 (v1.7.186 명부 파일 삭제, v1.7.189 일괄 등록 함수 제거).

    // 검색어에 맞는 사원 목록 반환 (동명이인 포함 — 사번 선택 드롭다운용)
    getAllDirectoryMatches(query) {
        if (!query) return [];
        const q = query.trim();
        const results = [];
        Object.entries(this.directory).forEach(([name, val]) => {
            if (!name.includes(q)) return;
            const ids = (typeof val === 'object' && Array.isArray(val.ids) && val.ids.length > 0)
                ? val.ids
                : [typeof val === 'object' ? String(val.id) : String(val)];
            ids.forEach(id => results.push({ name, id }));
        });
        return results;
    },

    // 동명이인 사번 선택 시 참고용 — 현재 선택된 클럽(clubHistory)에서 해당 사번의
    // 가장 최근 참석 이력 날짜를 반환 (없으면 null)
    getRecentClubAttendance(employeeId) {
        const id = String(employeeId);
        let latest = null;
        (this.clubHistory || []).forEach(entry => {
            const matched = (entry.attendees || []).some(a => a.employeeId != null && String(a.employeeId) === id);
            if (!matched) return;
            const time = entry.settlementDate
                ? new Date(entry.settlementDate + 'T00:00:00').getTime()
                : (entry.date ? new Date(entry.date).getTime() : (entry.id || 0));
            if (!latest || time > latest.time) {
                latest = { time, dateStr: entry.settlementDate || (entry.date ? formatLocalDateYMD(entry.date) : '') };
            }
        });
        return latest;
    },

    // 공유 이력 수정·삭제 시 작성자의 임시 입력, 영수증, 수신 메일은 읽지 않는다.
    async loadCreatorSyncData(key) {
        if (String(key) === '000000') return {};
        const ref = this.firebaseDb.ref(`settlements/${key}`);
        const [history, directory] = await Promise.all([
            ref.child('settlementHistory').once('value'),
            ref.child('directory').once('value')
        ]);
        return { settlementHistory: history.val(), directory: directory.val() };
    },

    buildPersonalHistoryForSync(historyList = this.settlementHistory) {
        const entries = Array.isArray(historyList) ? historyList : Object.values(historyList || {});
        // v1.6.242부터 확정된 새 이력은 globalHistory에만 첨부 원본을 보관한다.
        // 이전 이력은 global 원본 존재 여부가 보장되지 않으므로 보존 기한까지 그대로 둔다.
        return entries.map(entry => entry && entry.mediaStoredInGlobal ? stripHistoryMedia(entry) : entry);
    },

    // 현재 정산 1건에 포함될 첨부의 Base64 문자열 크기(대략적인 Firebase write 크기)를 계산한다.
    getDraftMediaBytes(overrides = {}) {
        const hasOverride = key => Object.prototype.hasOwnProperty.call(overrides, key);
        const eventPhotos = hasOverride('eventPhotos') ? overrides.eventPhotos : this.eventPhotos;
        const eventPhotoList = Array.isArray(eventPhotos) ? eventPhotos : (eventPhotos ? [eventPhotos] : []);
        const tempCorp = hasOverride('tempCorpReceiptImage') ? overrides.tempCorpReceiptImage : this.tempCorpReceiptImage;
        const tempPersonal = hasOverride('tempPersonalReceiptImage') ? overrides.tempPersonalReceiptImage : this.tempPersonalReceiptImage;
        // 수정 중인 항목은 임시 영수증으로 대체되므로 기존 첨부를 중복 합산하지 않는다.
        const settledItems = (this.expenseItems || []).filter(item => item.id !== this.editingItemId);
        const mediaValues = [
            ...eventPhotoList,
            tempCorp,
            tempPersonal
        ];
        settledItems.forEach(item => {
            mediaValues.push(item.receiptImage, item.corporateReceiptImage, item.personalReceiptImage);
        });
        return [...new Set(mediaValues.filter(Boolean))].reduce((sum, value) => sum + getMediaDataSize(value), 0);
    },

    isDraftMediaWithinLimit(overrides = {}) {
        return this.getDraftMediaBytes(overrides) <= MediaStoragePolicy.maxSettlementBytes;
    },

    save(syncFirebase = true) {
        const localStorage = window.ClubRegions?.regionStorage() || window.localStorage;
        // 수정 모드(editingHistoryId) 중에는 기존 임시저장(localStorage / settlements/{pin})을
        // 수정 대상 이력 내용으로 덮어쓰지 않는다 (새로고침 시 과거 이력이 새 정산 화면에 남는 현상 방지)
        if (this.editingHistoryId) {
            return Promise.resolve(false);
        }
        if (syncFirebase) {
            this.lastSessionUpdated = Date.now();
        } else if (!this.lastSessionUpdated) {
            this.lastSessionUpdated = Date.now();
        }
        if (this.currentPin) {
            this.lastSessionPin = String(this.currentPin);
        }
        // 1. 로컬 백업 저장 (오프라인 상태 대비)
        try {
            localStorage.setItem('club_session_last_updated', String(this.lastSessionUpdated));
            if (this.lastSessionPin) {
                localStorage.setItem('club_session_pin', this.lastSessionPin);
            }
            localStorage.setItem('club_expense_items', JSON.stringify(this.expenseItems));
            localStorage.setItem('club_expense_members', this.memberCount.toString());
            localStorage.setItem('club_expense_non_members', String(this.nonMemberCount || 0));
            localStorage.setItem('club_expense_event_note', this.eventNote || '');
            localStorage.setItem('club_custom_note_options', JSON.stringify(this.customNoteOptions || []));
            localStorage.setItem('club_expense_attendees', JSON.stringify(this.attendees));
            localStorage.setItem('club_report_email', this.reportEmail || '');
            localStorage.setItem('club_save_excel_device', this.saveExcelToDevice ? 'true' : 'false');
            // club_expense_rules → globalSettings/rules (관리자 전용, localStorage 저장 중단)
            // club_annual_budget → clubRegistry.budget (관리자 전용, localStorage 저장 중단)
            // club_used_budget → 동적 계산 (localStorage 저장 중단)
            // club_expense_prev_prize → clubRegistry.prizeUsed (관리자 전용, localStorage 저장 중단)
            localStorage.setItem('club_name', this.clubName);
            localStorage.setItem('club_id', this.clubId || '');
            // 확정 이력의 첨부 원본은 globalHistory 단일 기준으로 보관해 브라우저·개인 Firebase 용량을 줄인다.
            // 오프라인에서도 기존 첨부를 잃지 않도록 브라우저 백업은 원본 그대로 유지한다.
            try { localStorage.setItem('club_settlement_history', JSON.stringify(this.settlementHistory)); } catch(e) { window.reportSaveFailure?.('정산 이력 기기 백업', e, { notify: false }); }
            if (this.eventPhotos && this.eventPhotos.length > 0) {
                try { localStorage.setItem('club_event_photos', JSON.stringify(this.eventPhotos)); } catch(e) { window.reportSaveFailure?.('행사 사진 임시 저장', e, { message: '이 기기 저장 공간이 부족해 행사 사진을 임시 저장하지 못했습니다. 새로고침 전에 정산을 확정해 주세요.' }); }
            } else {
                localStorage.removeItem('club_event_photos');
            }
        } catch (e) {
            console.error("Local storage save failed:", e);
            window.reportSaveFailure?.('입력 내용 기기 임시 저장', e, { message: '이 기기에 입력 내용을 임시 저장하지 못했습니다(저장 공간 부족 등). 서버 저장은 계속 진행됩니다.' });
        }

        // 2. Firebase 온라인 실시간 클라우드 동기화
        if (syncFirebase && this.isLoggedIn && this.firebaseDb && this.currentPin) {
            const dataToSync = {
                // 세션 데이터만 유저별 저장 (영수증·행사 사진은 메일로 백업하므로 Firebase DB에는 저장하지 않음)
                memberCount: this.memberCount,
                nonMemberCount: this.nonMemberCount || 0,
                eventNote: this.eventNote || '',
                expenseItems: stripHistoryMedia({ expenseItems: this.expenseItems }).expenseItems,
                attendees: this.attendees,
                clubName: this.clubName,   // 마지막 선택 클럽명 (편의용)
                clubId: this.clubId || '', // 마지막 선택 클럽 ID (편의용)
                reportEmail: this.reportEmail || '',
                saveExcelToDevice: this.saveExcelToDevice !== false,
                // settlementHistory는 여기서 쓰지 않는다 (v1.7.108) — 정산 확정·이력 수정·삭제 시
                // 해당 흐름이 원자 update로 직접 저장한다. 일반 저장에서 낡은 로컬 사본으로 전체를
                // 덮어쓰면 다른 회원·관리자가 수정·삭제한 이력이 되살아난다.
                eventPhotos: null,
                lastUpdated: this.lastSessionUpdated || Date.now()
                // rules → globalSettings/rules (관리자 전용)
                // annualBudget → clubRegistry.budget (관리자 전용)
                // usedBudget → 동적 계산, 저장 불필요
                // previousPrizeTotal → clubRegistry.prizeUsed (관리자 전용)
            };
            // set()이 아닌 update() — set()은 위 목록에 없는 settlementHistory 키를 지워 버린다.
            return this.firebaseDb.ref(`settlements/${this.currentPin}`).update(dataToSync)
                .then(() => true)
                .catch(err => {
                    console.error("Firebase sync failed:", err);
                    window.reportSaveFailure?.('입력 내용 서버 임시 저장', err, { message: '입력 중인 정산 내용을 서버에 임시 저장하지 못했습니다. 네트워크를 확인해 주세요. (정산 확정은 별도로 저장됩니다)' });
                    return false;
                });
            // save() 시 globalHistory backfill 제거 — 관리자가 삭제한 항목을 되살리는 원인이 됨
            // 신규 정산 확정 시 finalizeSettlement()에서 직접 globalHistory에 쓰므로 여기선 불필요
        }
        return Promise.resolve(false);
    },

    // 보관 기한(정산 다음 해 1분기) 종료된 행사 사진·영수증만 제거한다.
    // 금액, 참석자, 항목명 등 정산 데이터는 절대 변경하지 않는다.
    async cleanupExpiredHistoryMedia() {
        if (!this.firebaseDb || !this.isLoggedIn || !this.currentPin) {
            return { cleanedGlobal: 0, cleanedPersonal: 0 };
        }

        const updates = {};
        let cleanedGlobal = 0;
        let cleanedPersonal = 0;
        const addMediaRemoval = (basePath, entry, isGlobal) => {
            if (!isHistoryMediaExpired(entry) || !hasHistoryMedia(entry)) return false;
            const cleaned = stripHistoryMedia(entry);
            updates[`${basePath}/eventPhotos`] = null;
            updates[`${basePath}/eventPhoto`] = null;
            if (getHistoryExpenseItems(entry).some(hasReceiptMedia)) {
                updates[`${basePath}/expenseItems`] = cleaned.expenseItems;
            }
            if (isGlobal) cleanedGlobal++;
            else cleanedPersonal++;
            return true;
        };

        try {
            const personalPins = new Set([String(this.currentPin)]);
            if (this.hasAdminAccess) {
                const [historySnapshot, deletedSnapshot] = await Promise.all([
                    this.firebaseDb.ref('globalHistory').once('value'),
                    this.firebaseDb.ref('deletedHistoryIds').once('value')
                ]);
                const deletedIds = new Set(Object.keys(deletedSnapshot.val() || {}));
                historySnapshot.forEach(child => {
                    if (deletedIds.has(String(child.key))) return;
                    const entry = child.val();
                    if (!entry || !isHistoryMediaExpired(entry)) return;
                    if (entry.creatorPin) personalPins.add(String(entry.creatorPin));
                    addMediaRemoval(`globalHistory/${child.key}`, entry, true);
                });
            }

            const personalSnapshots = await Promise.all([...personalPins].map(async pin => {
                try {
                    return [pin, await this.firebaseDb.ref(`settlements/${pin}/settlementHistory`).once('value')];
                } catch (err) {
                    console.warn(`만료 첨부 개인 이력 조회 실패 (${pin}):`, err);
                    return [pin, null];
                }
            }));
            personalSnapshots.forEach(([pin, snapshot]) => {
                if (!snapshot) return;
                snapshot.forEach(child => {
                    const entry = child.val();
                    addMediaRemoval(`settlements/${pin}/settlementHistory/${child.key}`, entry, false);
                });
            });

            if (Object.keys(updates).length > 0) {
                this.appendAuditUpdate(updates, {
                    action: 'DELETE',
                    targetType: '만료 첨부',
                    targetLabel: '보존기간 만료 사진·영수증',
                    summary: `보존기간이 지난 첨부 자동 정리: 공유 ${cleanedGlobal}건, 개인 ${cleanedPersonal}건`,
                    details: { 공유이력정리수: cleanedGlobal, 개인이력정리수: cleanedPersonal }
                }, { pin: 'system', name: '시스템 자동 정리', role: '시스템' });
                await this.firebaseDb.ref().update(updates);
            }
            return { cleanedGlobal, cleanedPersonal };
        } catch (err) {
            console.error('만료 첨부 자동 정리 실패:', err);
            return { cleanedGlobal: 0, cleanedPersonal: 0, error: err };
        }
    },
});
