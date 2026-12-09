// ═══════════════════════════════════════════════════════════════════════
// js/report-interim.js — 중간 결산 요약 모달·엑셀 (v1.7.114 export-reports.js에서 분리)
//  - buildInterimSummaryData / openInterimSummaryModal / downloadInterimSummaryExcel
//  YearEndPptGenerator 는 연간 결산 PPT 모듈이 만든 것을 인자로 받아 그대로 사용한다.
// ═══════════════════════════════════════════════════════════════════════

window.__installInterimReport = function (B, YearEndPptGenerator) {
    const isPinnedInterimBottomClub = (name) => String(name || '').replace(/\s+/g, ' ').trim() === '3M 동탄 운영진';

    function computeInterimTotals(rows, labTotalBudget) {
        const list = Array.isArray(rows) ? rows : [];
        const totalBudget = list.reduce((s, r) => s + (Number(r.budget) || 0), 0);
        const totalSupport = list.reduce((s, r) => s + (Number(r.support) || 0), 0);
        const totalEvents = list.reduce((s, r) => s + (Number(r.eventCount) || 0), 0);
        const totalRegular = list.reduce((s, r) => s + (Number(r.regularMembers) || 0), 0);
        const totalActual = list.reduce((s, r) => s + (Number(r.actualMembers) || 0), 0);
        const totalNonMembers = list.reduce((s, r) => s + (Number(r.nonMembers) || 0), 0);
        const totalAllMembers = totalRegular + totalNonMembers;
        const totalBudgetRatio = list.reduce((s, r) => s + (Number(r.budgetRatio) || 0), 0);
        const totalMemberRatio = list.reduce((s, r) => s + (Number(r.memberRatio) || 0), 0);
        return {
            totals: {
                name: '총합계',
                budget: totalBudget,
                support: totalSupport,
                remaining: totalBudget - totalSupport,
                eventCount: totalEvents,
                regularMembers: totalRegular,
                actualMembers: totalActual,
                nonMembers: totalNonMembers,
                totalMembers: totalAllMembers,
                budgetRatio: totalBudget > 0 ? Math.min(100, totalBudgetRatio) : 0,
                memberRatio: totalAllMembers > 0 ? Math.min(100, totalMemberRatio) : 0,
                burnRate: totalBudget > 0 ? (totalSupport / totalBudget) * 100 : 0,
                perPersonSupport: totalAllMembers > 0 ? Math.round(totalSupport / totalAllMembers) : 0,
                avgParticipants: totalEvents > 0 ? Math.round(totalAllMembers / totalEvents) : 0,
                noteText: ''
            },
            labRemainingBudget: labTotalBudget - totalBudget
        };
    }

    function buildInterimSummaryData(selectedYear, historyList, clubRegistry) {
        const yearStr = String(selectedYear || 'ALL');
        const filteredEntries = (historyList || []).filter(e => {
            if (!e) return false;
            if (yearStr === 'ALL') return true;
            return String(getHistoryEntryYear(e)) === yearStr;
        });

        const clubMap = new Map();
        const seenNames = new Set();
        Object.values(clubRegistry || {}).forEach(club => {
            if (!club) return;
            const name = String(club.name || '').trim();
            const key = name.toLowerCase();
            if (!name || seenNames.has(key)) return;
            seenNames.add(key);
            clubMap.set(key, {
                name,
                budget: Number(club.budget) || 0,
                support: 0,
                eventCount: 0,
                regularMembers: 0,
                actualMembers: 0,
                uniqueAttendeeKeys: new Set(),
                attendeeCountMap: new Map(),
                events: [],
                nonMembers: 0,
                noteCounts: new Map()
            });
        });

        filteredEntries.forEach(entry => {
            const name = String(entry.clubName || '기본 클럽').trim() || '기본 클럽';
            const key = name.toLowerCase();
            if (!clubMap.has(key)) {
                clubMap.set(key, {
                    name,
                    budget: 0,
                    support: 0,
                    eventCount: 0,
                    regularMembers: 0,
                    actualMembers: 0,
                    uniqueAttendeeKeys: new Set(),
                    attendeeCountMap: new Map(),
                    events: [],
                    nonMembers: 0,
                    noteCounts: new Map()
                });
            }
            const row = clubMap.get(key);
            const entrySupport = Math.max(0, parseAmount(entry.finalSupportAmount));
            row.support += entrySupport;
            row.eventCount += 1;
            const regCnt = Number(entry.memberCount) || (Array.isArray(entry.attendees) ? entry.attendees.length : 0);
            const nonCnt = Math.max(0, parseInt(entry.nonMemberCount, 10) || 0);
            row.regularMembers += regCnt;
            row.nonMembers += nonCnt;

            const entryDate = entry.settlementDate || (entry.date ? String(entry.date).slice(0, 10) : '-');
            const note = String(entry.eventNote || '').trim();
            row.events.push({
                date: entryDate,
                memberCount: regCnt,
                support: entrySupport,
                note
            });

            if (Array.isArray(entry.attendees)) {
                const seenInEntry = new Set();
                entry.attendees.forEach(att => {
                    if (!att) return;
                    const empId = (typeof att === 'object' && att.employeeId) ? String(att.employeeId).trim() : '';
                    const attName = (typeof att === 'object' ? (att.name || '') : String(att)).trim();
                    const uKey = empId ? `id:${empId}` : (attName ? `name:${attName}` : '');
                    if (uKey) {
                        row.uniqueAttendeeKeys.add(uKey);
                        if (!seenInEntry.has(uKey)) {
                            seenInEntry.add(uKey);
                            const prevAtt = row.attendeeCountMap.get(uKey);
                            if (prevAtt) {
                                prevAtt.count += 1;
                            } else {
                                row.attendeeCountMap.set(uKey, { name: attName || '이름 없음', empId, count: 1 });
                            }
                        }
                    }
                });
            }

            if (note) {
                row.noteCounts.set(note, (row.noteCounts.get(note) || 0) + 1);
            }
        });

        const rows = Array.from(clubMap.values()).sort((a, b) => a.name.localeCompare(b.name, 'ko'));
        const totalBudget = rows.reduce((s, r) => s + r.budget, 0);
        const totalRegular = rows.reduce((s, r) => s + r.regularMembers, 0);
        const totalNonMembers = rows.reduce((s, r) => s + r.nonMembers, 0);
        const totalAllMembers = totalRegular + totalNonMembers;

        const computedRows = rows.map(r => {
            const totalClubMembers = r.regularMembers + r.nonMembers;
            const actualMembers = r.uniqueAttendeeKeys ? r.uniqueAttendeeKeys.size : 0;
            const remaining = r.budget - r.support;
            const budgetRatio = totalBudget > 0 ? (r.budget / totalBudget) * 100 : 0;
            const memberRatio = totalAllMembers > 0 ? (totalClubMembers / totalAllMembers) * 100 : 0;
            const burnRate = r.budget > 0 ? (r.support / r.budget) * 100 : 0;
            const perPersonSupport = totalClubMembers > 0 ? Math.round(r.support / totalClubMembers) : 0;
            const avgParticipants = r.eventCount > 0 ? Math.round(totalClubMembers / r.eventCount) : 0;
            const noteText = Array.from(r.noteCounts.entries())
                .map(([n, cnt]) => `${n} ${cnt}회`)
                .join(', ');
            const sortedEvents = (r.events || []).slice().sort((a, b) => String(b.date).localeCompare(String(a.date)));
            const eventLines = sortedEvents.map((ev, idx) =>
                `${idx + 1}. ${ev.date} | 참석 ${ev.memberCount}명 | 지원 ${formatAmount(ev.support)}원${ev.note ? ` (${ev.note})` : ''}`
            );
            const eventTooltip = eventLines.length > 0
                ? `[${r.name} 정산 내역 (${eventLines.length}건)]\n${eventLines.join('\n')}`
                : `${r.name} 정산 내역 없음`;
            const attList = Array.from((r.attendeeCountMap || new Map()).values())
                .sort((a, b) => (b.count - a.count) || a.name.localeCompare(b.name, 'ko-KR'));
            const attFormatted = attList.map(a => `${a.name} (${a.count}회)`);
            let attLines = attFormatted;
            if (attFormatted.length > 10) {
                attLines = [];
                for (let i = 0; i < attFormatted.length; i += 2) {
                    attLines.push(attFormatted.slice(i, i + 2).join(' · '));
                }
            }
            const actualMembersTooltip = attLines.length > 0
                ? `[${r.name} 실참석 ${attList.length}명]\n${attLines.join('\n')}`
                : `${r.name} 실참석 내역 없음`;
            return {
                name: r.name,
                budget: r.budget,
                support: r.support,
                eventCount: r.eventCount,
                regularMembers: r.regularMembers,
                actualMembers,
                nonMembers: r.nonMembers,
                remaining,
                totalMembers: totalClubMembers,
                budgetRatio,
                memberRatio,
                burnRate,
                perPersonSupport,
                avgParticipants,
                noteText,
                eventTooltip,
                actualMembersTooltip
            };
        }).sort((a, b) => {
            const aPin = isPinnedInterimBottomClub(a.name);
            const bPin = isPinnedInterimBottomClub(b.name);
            if (aPin !== bPin) return aPin ? 1 : -1;
            const aFull = (a.budget > 0 && a.burnRate >= 99.95) ? 1 : 0;
            const bFull = (b.budget > 0 && b.burnRate >= 99.95) ? 1 : 0;
            if (bFull !== aFull) return bFull - aFull;
            if (Math.abs(b.burnRate - a.burnRate) > 0.001) return b.burnRate - a.burnRate;
            if (b.support !== a.support) return b.support - a.support;
            return a.name.localeCompare(b.name, 'ko');
        });

        const labTotalBudget = yearStr === 'ALL'
            ? Math.max(0, Number(AppState.clubTotalBudget) || 0)
            : Math.max(0, Number(AppState.getClubTotalBudgetForYear(yearStr)) || 0);
        const { totals, labRemainingBudget } = computeInterimTotals(computedRows, labTotalBudget);

        return { year: yearStr, rows: computedRows, totals, labTotalBudget, labRemainingBudget };
    }

    let currentInterimSummaryData = null;
    let _activeInterimFilterPopover = null;
    let _activeInterimFilterCol = null;

    function closeInterimFilterPopover() {
        if (_activeInterimFilterPopover) {
            _activeInterimFilterPopover.remove();
            _activeInterimFilterPopover = null;
        }
        _activeInterimFilterCol = null;
    }

    document.addEventListener('pointerdown', (e) => {
        if (!_activeInterimFilterPopover) return;
        if (_activeInterimFilterPopover.contains(e.target)) return;
        if (e.target.closest && e.target.closest('.interim-th-filterable')) return;
        closeInterimFilterPopover();
    });

    async function openInterimSummaryModal() {
        if (!AppState.hasAdminAccess) return;
        const modal = document.getElementById('interim-summary-modal');
        const yearSelect = document.getElementById('interim-summary-year-select');
        const tableWrap = document.getElementById('interim-summary-table-wrap');
        if (!modal || !yearSelect || !tableWrap) return;

        closeInterimFilterPopover();
        modal.classList.remove('hidden');
        tableWrap.innerHTML = '<div style="padding:2rem; text-align:center; color:var(--text-secondary);">데이터를 집계하는 중입니다...</div>';

        let historyList = B.lastHistoryList;
        if (firebaseDb) {
            try {
                const [snapshot, deletedSnap] = await Promise.all([
                    firebaseDb.ref('globalHistory').once('value'),
                    firebaseDb.ref('deletedHistoryIds').once('value')
                ]);
                const historyData = snapshot.val() || {};
                const delIds = deletedSnap.val() || {};
                historyList = (typeof window.extractValidGlobalHistory === 'function'
                    ? window.extractValidGlobalHistory(historyData, delIds, firebaseDb)
                    : Object.values(historyData).filter(e => e && !delIds[String(e.id)])
                ).sort(compareHistoryEntriesNewestFirst);
                B.lastHistoryList = historyList;
            } catch (e) {
                console.error('중간 결산 이력 로드 실패:', e);
            }
        }

        const years = YearEndPptGenerator.getAvailableYears(historyList);
        const defaultYear = String(_selectedQueryYear || new Date().getFullYear());
        yearSelect.innerHTML = years.map(y => `<option value="${y}" ${String(y) === defaultYear ? 'selected' : ''}>${y}년</option>`).join('') +
            `<option value="ALL" ${defaultYear === 'ALL' ? 'selected' : ''}>전체 연도</option>`;

        const INTERIM_COLS = [
            { key: 'name', label: '클럽명', align: 'left', type: 'text' },
            { key: 'budget', label: '예산', align: 'right', type: 'currency' },
            { key: 'budgetRatio', label: '예산 비율', align: 'right', type: 'percent' },
            { key: 'support', label: '지원금', align: 'right', type: 'currency' },
            { key: 'perPersonSupport', label: '인당 회사지원금', align: 'right', type: 'currency' },
            { key: 'remaining', label: '잔여금액', align: 'right', type: 'currency' },
            { key: 'burnRate', label: '소진율', align: 'right', type: 'percent' },
            { key: 'eventCount', label: '행사수', align: 'right', type: 'number' },
            { key: 'regularMembers', label: '총 참석자', align: 'right', type: 'number' },
            { key: 'actualMembers', label: '실참석', align: 'right', type: 'number' },
            { key: 'nonMembers', label: '비회원', align: 'right', type: 'number' },
            { key: 'avgParticipants', label: '평균 참여 인원수', align: 'right', type: 'number' },
            { key: 'memberRatio', label: '인원 비율', align: 'right', type: 'percent' },
            { key: 'noteText', label: '비고', align: 'left', type: 'text' }
        ];
        const colDefMap = Object.fromEntries(INTERIM_COLS.map(c => [c.key, c]));

        let interimSortKey = null;
        let interimSortDir = 'asc';
        const interimColFilters = Object.fromEntries(INTERIM_COLS.map(c => [c.key, null]));

        const getInterimColKey = (row, colKey) => {
            const def = colDefMap[colKey];
            if (!def) return '';
            if (def.type === 'percent') return (Number(row[colKey]) || 0).toFixed(1);
            if (def.type === 'currency' || def.type === 'number') return String(Number(row[colKey]) || 0);
            if (colKey === 'noteText') return String(row.noteText || '').trim() || '-';
            return String(row[colKey] || '').trim();
        };

        const getInterimColLabel = (row, colKey) => {
            const def = colDefMap[colKey];
            if (!def) return '';
            if (def.type === 'currency') return SettlementCalculator.formatCurrency(Number(row[colKey]) || 0);
            if (def.type === 'percent') return `${(Number(row[colKey]) || 0).toFixed(1)}%`;
            if (def.type === 'number') return `${Number(row[colKey]) || 0}`;
            if (colKey === 'noteText') return String(row.noteText || '').trim() || '-';
            return String(row[colKey] || '').trim();
        };

        const formatInterimTitle = (selYear) => {
            const now = new Date();
            const curY = now.getFullYear();
            const curM = now.getMonth() + 1;
            const curD = now.getDate();
            if (String(selYear) === 'ALL') {
                return `전체 기간 ~ ${curY}년 ${curM}월 ${curD}일 진행 내역`;
            }
            if (String(selYear) === String(curY)) {
                return `${selYear}년 1월 ~ ${curY}년 ${curM}월 ${curD}일 진행 내역`;
            }
            return `${selYear}년 1월 ~ ${selYear}년 12월 진행 내역`;
        };

        const openInterimFilterPopover = (colKey, anchorEl, allBaseRows) => {
            if (_activeInterimFilterPopover && _activeInterimFilterCol === colKey) {
                closeInterimFilterPopover();
                return;
            }
            closeInterimFilterPopover();
            _activeInterimFilterCol = colKey;

            const def = colDefMap[colKey];
            const isTextCol = def.type === 'text';

            const baseRows = allBaseRows.filter(item => {
                for (const other of INTERIM_COLS) {
                    if (other.key === colKey) continue;
                    const set = interimColFilters[other.key];
                    if (set instanceof Set && !set.has(getInterimColKey(item, other.key))) {
                        return false;
                    }
                }
                return true;
            });
            const sourceRows = baseRows.length > 0 ? baseRows : allBaseRows;

            const valueMap = new Map();
            sourceRows.forEach(row => {
                const key = getInterimColKey(row, colKey);
                const label = getInterimColLabel(row, colKey);
                const numVal = isTextCol ? 0 : (Number(row[colKey]) || 0);
                if (!valueMap.has(key)) {
                    valueMap.set(key, { key, label, numVal, count: 1 });
                } else {
                    valueMap.get(key).count += 1;
                }
            });
            const existingSet = interimColFilters[colKey];
            if (existingSet instanceof Set) {
                allBaseRows.forEach(row => {
                    const key = getInterimColKey(row, colKey);
                    if (existingSet.has(key) && !valueMap.has(key)) {
                        valueMap.set(key, {
                            key,
                            label: getInterimColLabel(row, colKey),
                            numVal: isTextCol ? 0 : (Number(row[colKey]) || 0),
                            count: 0
                        });
                    }
                });
            }

            const uniqueItems = Array.from(valueMap.values()).sort((a, b) => {
                if (isTextCol) return a.label.localeCompare(b.label, 'ko-KR');
                return b.numVal - a.numVal;
            });

            const ascLabel = isTextCol ? '↑ 가나다순 정렬 (오름차순)' : '↑ 낮은순 정렬 (오름차순)';
            const descLabel = isTextCol ? '↓ 가나다 역순 정렬 (내림차순)' : '↓ 높은순 정렬 (내림차순)';

            const popover = document.createElement('div');
            popover.className = 'club-excel-filter-popover';
            popover.style.zIndex = '10400';
            popover.setAttribute('role', 'dialog');
            popover.setAttribute('aria-label', `${def.label} 정렬 및 필터`);

            const isAscActive = interimSortKey === colKey && interimSortDir === 'asc';
            const isDescActive = interimSortKey === colKey && interimSortDir === 'desc';

            popover.innerHTML = `
                <div class="club-excel-filter-section-title">${AppState.escapeHtml(def.label)} 정렬</div>
                <button type="button" class="club-excel-sort-btn ${isDescActive ? 'is-active' : ''}" data-sort-dir="desc">${descLabel}</button>
                <button type="button" class="club-excel-sort-btn ${isAscActive ? 'is-active' : ''}" data-sort-dir="asc">${ascLabel}</button>
                <div class="club-excel-divider"></div>
                <div class="club-excel-filter-section-title">목록 필터 (체크 선택)</div>
                <input type="text" class="club-excel-search-input" placeholder="${isTextCol ? '텍스트 검색...' : '값 검색...'}" autocomplete="off">
                <div class="club-excel-checklist"></div>
                <div class="club-excel-actions">
                    <button type="button" class="btn-secondary club-excel-clear-btn">전체 해제/초기화</button>
                    <button type="button" class="btn-primary-sm club-excel-apply-btn">확인</button>
                </div>
            `;

            const checklistEl = popover.querySelector('.club-excel-checklist');
            const searchInputEl = popover.querySelector('.club-excel-search-input');
            const selectedKeys = new Set(
                existingSet instanceof Set ? Array.from(existingSet) : uniqueItems.map(it => it.key)
            );

            function renderChecklist(keyword = '') {
                const kw = keyword.trim().toLowerCase();
                const visibleItems = kw
                    ? uniqueItems.filter(it => it.label.toLowerCase().includes(kw) || it.key.toLowerCase().includes(kw))
                    : uniqueItems;
                const frag = document.createDocumentFragment();

                const allRow = document.createElement('label');
                allRow.className = 'club-excel-check-item select-all-row';
                const allChecked = visibleItems.length > 0 && visibleItems.every(it => selectedKeys.has(it.key));
                const someChecked = visibleItems.some(it => selectedKeys.has(it.key));
                allRow.innerHTML = `
                    <input type="checkbox" class="club-excel-check-all" ${allChecked ? 'checked' : ''}>
                    <span class="club-excel-check-label">(전체 선택)</span>
                    <span class="club-excel-check-count">${visibleItems.length}개</span>
                `;
                const allCheckbox = allRow.querySelector('.club-excel-check-all');
                if (allCheckbox && !allChecked && someChecked) {
                    allCheckbox.indeterminate = true;
                }
                allCheckbox.addEventListener('change', () => {
                    if (allCheckbox.checked) visibleItems.forEach(it => selectedKeys.add(it.key));
                    else visibleItems.forEach(it => selectedKeys.delete(it.key));
                    renderChecklist(searchInputEl.value);
                });
                frag.appendChild(allRow);

                visibleItems.forEach(it => {
                    const itemLabel = document.createElement('label');
                    itemLabel.className = 'club-excel-check-item';
                    const checked = selectedKeys.has(it.key);
                    itemLabel.innerHTML = `
                        <input type="checkbox" class="club-excel-check-val" data-val-key="${AppState.escapeHtml(it.key)}" ${checked ? 'checked' : ''}>
                        <span class="club-excel-check-label" title="${AppState.escapeHtml(it.label)}">${AppState.escapeHtml(it.label)}</span>
                        ${it.count > 1 ? `<span class="club-excel-check-count">(${it.count})</span>` : ''}
                    `;
                    const cb = itemLabel.querySelector('.club-excel-check-val');
                    cb.addEventListener('change', () => {
                        if (cb.checked) selectedKeys.add(it.key);
                        else selectedKeys.delete(it.key);
                        const nowAll = visibleItems.length > 0 && visibleItems.every(v => selectedKeys.has(v.key));
                        const nowSome = visibleItems.some(v => selectedKeys.has(v.key));
                        allCheckbox.checked = nowAll;
                        allCheckbox.indeterminate = !nowAll && nowSome;
                    });
                    frag.appendChild(itemLabel);
                });
                checklistEl.replaceChildren(frag);
            }

            renderChecklist('');
            searchInputEl.addEventListener('input', () => renderChecklist(searchInputEl.value));

            popover.querySelectorAll('.club-excel-sort-btn').forEach(btn => {
                btn.addEventListener('click', () => {
                    interimSortKey = colKey;
                    interimSortDir = btn.getAttribute('data-sort-dir') === 'desc' ? 'desc' : 'asc';
                    closeInterimFilterPopover();
                    renderTable();
                });
            });

            popover.querySelector('.club-excel-clear-btn').addEventListener('click', () => {
                interimColFilters[colKey] = null;
                closeInterimFilterPopover();
                renderTable();
            });

            popover.querySelector('.club-excel-apply-btn').addEventListener('click', () => {
                if (selectedKeys.size === 0 || selectedKeys.size >= uniqueItems.length) {
                    interimColFilters[colKey] = selectedKeys.size === 0 ? new Set() : null;
                } else {
                    interimColFilters[colKey] = new Set(selectedKeys);
                }
                closeInterimFilterPopover();
                renderTable();
            });

            document.body.appendChild(popover);
            const rect = anchorEl.getBoundingClientRect();
            const popRect = popover.getBoundingClientRect();
            let left = rect.left;
            if (left + popRect.width > window.innerWidth - 12) {
                left = Math.max(12, window.innerWidth - popRect.width - 12);
            }
            let top = rect.bottom + 6;
            if (top + popRect.height > window.innerHeight - 12) {
                top = Math.max(12, rect.top - popRect.height - 6);
            }
            popover.style.left = `${left}px`;
            popover.style.top = `${top}px`;
            _activeInterimFilterPopover = popover;
        };

        const renderTable = () => {
            const selYear = yearSelect.value || defaultYear;
            const titleText = formatInterimTitle(selYear);
            const titleEl = document.getElementById('interim-summary-modal-title');
            if (titleEl) titleEl.textContent = `📋 ${titleText}`;

            const targetClubRegistry = selYear === 'ALL' ? AppState.clubRegistry : AppState.getClubRegistryForYear(selYear);
            const baseSummary = buildInterimSummaryData(selYear, historyList, targetClubRegistry);
            const baseRows = baseSummary.rows;

            // 엑셀형 필터 적용
            const filteredRows = baseRows.filter(item => {
                for (const col of INTERIM_COLS) {
                    const set = interimColFilters[col.key];
                    if (set instanceof Set && !set.has(getInterimColKey(item, col.key))) {
                        return false;
                    }
                }
                return true;
            });

            // 정렬 적용 (단, 3M 동탄 운영진은 정렬/필터 여부와 무관하게 항상 맨 아래 고정)
            const sortedRows = filteredRows.slice();
            if (interimSortKey) {
                const def = colDefMap[interimSortKey];
                const dirFactor = interimSortDir === 'desc' ? -1 : 1;
                sortedRows.sort((a, b) => {
                    const aPin = isPinnedInterimBottomClub(a.name);
                    const bPin = isPinnedInterimBottomClub(b.name);
                    if (aPin !== bPin) return aPin ? 1 : -1;
                    let cmp = 0;
                    if (def && def.type === 'text') {
                        cmp = String(a[interimSortKey] || '').localeCompare(String(b[interimSortKey] || ''), 'ko-KR');
                    } else {
                        cmp = (Number(a[interimSortKey]) || 0) - (Number(b[interimSortKey]) || 0);
                    }
                    if (cmp !== 0) return cmp * dirFactor;
                    return a.name.localeCompare(b.name, 'ko-KR');
                });
            }

            const { totals: filteredTotals, labRemainingBudget } = computeInterimTotals(sortedRows, baseSummary.labTotalBudget);
            currentInterimSummaryData = {
                year: baseSummary.year,
                titleText,
                rows: sortedRows,
                totals: filteredTotals,
                labTotalBudget: baseSummary.labTotalBudget,
                labRemainingBudget
            };

            const isLight = document.documentElement.getAttribute('data-app-theme') === 'light';
            const thStyle = `padding:0.5rem 0.55rem; font-size:0.78rem; font-weight:700; white-space:nowrap; border-bottom:2px solid var(--card-border); background:${isLight ? '#e2e8f0' : 'rgba(15,23,42,0.92)'}; color:var(--text-primary); position:sticky; top:0; z-index:2; cursor:pointer; user-select:none;`;
            const tdBase = `padding:0.42rem 0.55rem; font-size:0.8rem; border-bottom:1px solid var(--card-border); white-space:nowrap;`;

            const bodyHtml = sortedRows.length > 0
                ? sortedRows.map(r => {
                    const isExhausted = r.budget > 0 && r.burnRate >= 99.95;
                    const rowHighlight = isExhausted
                        ? (isLight ? 'background:rgba(250,204,21,0.22);' : 'background:rgba(250,204,21,0.12);')
                        : '';
                    const burnBg = isExhausted
                        ? (isLight ? 'background:#15803d; color:#ffffff; font-weight:700;' : 'background:rgba(22,163,74,0.85); color:#ffffff; font-weight:700;')
                        : '';
                    const remColor = r.remaining < 0
                        ? (isLight ? 'color:#dc2626; font-weight:700;' : 'color:#f87171; font-weight:700;')
                        : (r.remaining === 0 ? 'color:var(--text-muted);' : (isLight ? 'color:#1e40af; font-weight:600;' : 'color:#93c5fd; font-weight:600;'));
                    return `
                        <tr style="${rowHighlight}">
                            <td style="${tdBase} font-weight:700; text-align:left;">${AppState.escapeHtml(r.name)}</td>
                            <td style="${tdBase} text-align:right;">${formatAmount(r.budget)}</td>
                            <td style="${tdBase} text-align:right;">${r.budgetRatio.toFixed(1)}%</td>
                            <td style="${tdBase} text-align:right;">${formatAmount(r.support)}</td>
                            <td style="${tdBase} text-align:right;">${formatAmount(r.perPersonSupport)}</td>
                            <td style="${tdBase} text-align:right; ${remColor}">${formatAmount(r.remaining)}</td>
                            <td style="${tdBase} text-align:right; ${burnBg}">${r.burnRate.toFixed(1)}%</td>
                            <td style="${tdBase} text-align:right; cursor:help; text-decoration:underline dotted; text-underline-offset:3px;" data-tooltip="${AppState.escapeHtml(r.eventTooltip || '')}" tabindex="0">${r.eventCount}</td>
                            <td style="${tdBase} text-align:right;">${r.regularMembers}</td>
                            <td style="${tdBase} text-align:right; font-weight:600; color:var(--color-primary); cursor:help; text-decoration:underline dotted; text-underline-offset:3px;" data-tooltip="${AppState.escapeHtml(r.actualMembersTooltip || '')}" tabindex="0">${r.actualMembers}</td>
                            <td style="${tdBase} text-align:right;">${r.nonMembers}</td>
                            <td style="${tdBase} text-align:right;">${r.avgParticipants}</td>
                            <td style="${tdBase} text-align:right;">${r.memberRatio.toFixed(1)}%</td>
                            <td style="${tdBase} text-align:left; color:${r.noteText ? 'var(--color-secondary)' : 'var(--text-muted)'}; font-weight:${r.noteText ? '600' : '400'};">${AppState.escapeHtml(r.noteText || '-')}</td>
                        </tr>
                    `;
                }).join('')
                : `<tr><td colspan="14" style="padding:1.8rem 1rem; text-align:center; color:var(--text-secondary);">선택한 필터 조건에 일치하는 클럽이 없습니다. <button type="button" id="interim-reset-all-filters-btn" class="btn-secondary" style="margin-left:0.5rem; padding:0.25rem 0.65rem; font-size:0.76rem;">필터 모두 해제</button></td></tr>`;

            const t = filteredTotals;
            const totalRowBg = isLight ? 'background:#e2e8f0; color:#0f172a;' : 'background:rgba(30,41,59,0.95); color:#f8fafc;';
            const labRowBg = isLight ? 'background:#fef9c3; color:#0f172a;' : 'background:rgba(234,179,8,0.14); color:#fef08a;';
            const labBalColor = labRemainingBudget < 0
                ? (isLight ? 'color:#dc2626;' : 'color:#f87171;')
                : (isLight ? 'color:#1e40af;' : 'color:#93c5fd;');
            const footHtml = `
                <tr style="${totalRowBg} font-weight:800;">
                    <td style="${tdBase} text-align:left; border-top:2px solid var(--card-border);">${t.name}</td>
                    <td style="${tdBase} text-align:right; border-top:2px solid var(--card-border);">${formatAmount(t.budget)}</td>
                    <td style="${tdBase} text-align:right; border-top:2px solid var(--card-border);">${t.budgetRatio.toFixed(1)}%</td>
                    <td style="${tdBase} text-align:right; border-top:2px solid var(--card-border);">${formatAmount(t.support)}</td>
                    <td style="${tdBase} text-align:right; border-top:2px solid var(--card-border);">${formatAmount(t.perPersonSupport)}</td>
                    <td style="${tdBase} text-align:right; border-top:2px solid var(--card-border);">${formatAmount(t.remaining)}</td>
                    <td style="${tdBase} text-align:right; border-top:2px solid var(--card-border);">${t.burnRate.toFixed(1)}%</td>
                    <td style="${tdBase} text-align:right; border-top:2px solid var(--card-border);">${t.eventCount}</td>
                    <td style="${tdBase} text-align:right; border-top:2px solid var(--card-border);">${t.regularMembers}</td>
                    <td style="${tdBase} text-align:right; border-top:2px solid var(--card-border); color:var(--color-primary);">${t.actualMembers}</td>
                    <td style="${tdBase} text-align:right; border-top:2px solid var(--card-border);">${t.nonMembers}</td>
                    <td style="${tdBase} text-align:right; border-top:2px solid var(--card-border);">${t.avgParticipants}</td>
                    <td style="${tdBase} text-align:right; border-top:2px solid var(--card-border);">${t.memberRatio.toFixed(1)}%</td>
                    <td style="${tdBase} text-align:left; border-top:2px solid var(--card-border);"></td>
                </tr>
                <tr style="${labRowBg} font-weight:800;">
                    <td style="${tdBase} text-align:left; border-top:1px solid var(--card-border);">연구소 총 예산</td>
                    <td style="${tdBase} text-align:right; border-top:1px solid var(--card-border);">${formatAmount(baseSummary.labTotalBudget)}</td>
                    <td colspan="12" style="${tdBase} text-align:left; border-top:1px solid var(--card-border); font-weight:500; font-size:0.74rem; color:var(--text-secondary);"></td>
                </tr>
                <tr style="${labRowBg} font-weight:800;">
                    <td style="${tdBase} text-align:left; border-top:1px solid var(--card-border);">연구소 예산 잔액</td>
                    <td style="${tdBase} text-align:right; border-top:1px solid var(--card-border); ${labBalColor}">${formatAmount(labRemainingBudget)}</td>
                    <td colspan="12" style="${tdBase} text-align:left; border-top:1px solid var(--card-border);"></td>
                </tr>
            `;

            const headHtml = INTERIM_COLS.map(col => {
                const isFiltered = interimColFilters[col.key] instanceof Set;
                const isSorted = interimSortKey === col.key;
                const arrow = isSorted ? (interimSortDir === 'desc' ? '▼' : '▲') : (isFiltered ? '⏷' : '▾');
                const activeStyle = (isFiltered || isSorted) ? 'color:var(--color-primary);' : 'opacity:0.65;';
                return `<th class="interim-th-filterable ${isFiltered || isSorted ? 'is-filtered' : ''}" data-interim-col="${col.key}" style="${thStyle} text-align:${col.align};" title="클릭하여 정렬/필터">${col.label} <span class="club-th-arrow" style="font-size:0.68rem; margin-left:2px; ${activeStyle}">${arrow}</span></th>`;
            }).join('');

            tableWrap.innerHTML = `
                <table style="width:100%; border-collapse:collapse; min-width:1020px;">
                    <thead>
                        <tr>${headHtml}</tr>
                    </thead>
                    <tbody>${bodyHtml}</tbody>
                    <tfoot>${footHtml}</tfoot>
                </table>
            `;

            tableWrap.querySelectorAll('.interim-th-filterable').forEach(th => {
                th.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const colKey = th.getAttribute('data-interim-col');
                    if (colKey) openInterimFilterPopover(colKey, th, baseRows);
                });
            });

            const resetAllBtn = document.getElementById('interim-reset-all-filters-btn');
            if (resetAllBtn) {
                resetAllBtn.addEventListener('click', () => {
                    INTERIM_COLS.forEach(c => { interimColFilters[c.key] = null; });
                    interimSortKey = null;
                    renderTable();
                });
            }
        };

        yearSelect.onchange = () => {
            INTERIM_COLS.forEach(c => { interimColFilters[c.key] = null; });
            interimSortKey = null;
            closeInterimFilterPopover();
            renderTable();
        };
        renderTable();
    }

    function closeInterimSummaryModal() {
        closeInterimFilterPopover();
        document.getElementById('interim-summary-modal')?.classList.add('hidden');
    }

    async function downloadInterimSummaryExcel() {
        if (!currentInterimSummaryData || typeof XLSX === 'undefined') {
            alert('엑셀 라이브러리가 준비되지 않았습니다.');
            return;
        }
        const { year, titleText, rows, totals, labTotalBudget, labRemainingBudget } = currentInterimSummaryData;
        const headers = ['클럽명', '예산', '예산 비율(%)', '지원금', '인당 회사지원금', '잔여금액', '소진율(%)', '행사수', '총 참석자', '실참석', '비회원', '평균 참여 인원수', '인원 비율(%)', '비고'];
        const aoa = [
            [titleText || `${year}년 진행 내역`],
            [],
            headers
        ];
        rows.forEach(r => {
            aoa.push([
                r.name,
                r.budget,
                Number(r.budgetRatio.toFixed(1)),
                r.support,
                r.perPersonSupport,
                r.remaining,
                Number(r.burnRate.toFixed(1)),
                r.eventCount,
                r.regularMembers,
                r.actualMembers || 0,
                r.nonMembers,
                r.avgParticipants,
                Number(r.memberRatio.toFixed(1)),
                r.noteText || ''
            ]);
        });
        aoa.push([
            totals.name,
            totals.budget,
            Number(totals.budgetRatio.toFixed(1)),
            totals.support,
            totals.perPersonSupport,
            totals.remaining,
            Number(totals.burnRate.toFixed(1)),
            totals.eventCount,
            totals.regularMembers,
            totals.actualMembers || 0,
            totals.nonMembers,
            totals.avgParticipants,
            Number(totals.memberRatio.toFixed(1)),
            ''
        ]);
        aoa.push(['연구소 총 예산', labTotalBudget, '', '', '', '', '', '', '', '', '', '', '', '']);
        aoa.push(['연구소 예산 잔액', labRemainingBudget, '', '', '', '', '', '', '', '', '', '', '', '']);

        const ws = XLSX.utils.aoa_to_sheet(aoa);
        ws['!cols'] = [
            { wch: 18 }, { wch: 14 }, { wch: 13 }, { wch: 14 }, { wch: 13 },
            { wch: 14 }, { wch: 11 }, { wch: 9 }, { wch: 9 }, { wch: 9 },
            { wch: 9 }, { wch: 17 }, { wch: 13 }, { wch: 24 }
        ];
        const totalRow1 = 4 + rows.length;
        const labTotalRow1 = totalRow1 + 1;
        const labRemainRow1 = totalRow1 + 2;
        ws['!merges'] = [
            { s: { r: 0, c: 0 }, e: { r: 0, c: 13 } },
            { s: { r: labTotalRow1 - 1, c: 1 }, e: { r: labTotalRow1 - 1, c: 13 } },
            { s: { r: labRemainRow1 - 1, c: 1 }, e: { r: labRemainRow1 - 1, c: 13 } }
        ];
        ws['!rows'] = [
            { hpt: 28 },
            { hpt: 8 },
            { hpt: 24 },
            ...rows.map(() => ({ hpt: 21 })),
            { hpt: 23 },
            { hpt: 22 },
            { hpt: 22 }
        ];

        const wb = XLSX.utils.book_new();
        const sheetName = year === 'ALL' ? '전체_중간결산' : `${year}년_중간결산`;
        XLSX.utils.book_append_sheet(wb, ws, sheetName);
        const fileName = year === 'ALL' ? '중간_결산_전체.xlsx' : `중간_결산_${year}년.xlsx`;

        if (typeof JSZip === 'undefined') {
            XLSX.writeFile(wb, fileName);
            return;
        }

        try {
            const rawBytes = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
            const zip = await JSZip.loadAsync(rawBytes);

            // 테마 스타일 XML 생성 (타이틀, 헤더, 100% 소진 강조, 소진율 100% 녹색 배지, 총합계, 연구소 예산 행)
            const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <numFmts count="3">
    <numFmt numFmtId="164" formatCode="#,##0"/>
    <numFmt numFmtId="165" formatCode="0.0&quot;%&quot;"/>
    <numFmt numFmtId="166" formatCode="0.0&quot;%&quot;"/>
  </numFmts>
  <fonts count="10">
    <font><sz val="10"/><color rgb="FF0F172A"/><name val="맑은 고딕"/></font>
    <font><b/><sz val="13"/><color rgb="FFFFFFFF"/><name val="맑은 고딕"/></font>
    <font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="맑은 고딕"/></font>
    <font><b/><sz val="10"/><color rgb="FF0F172A"/><name val="맑은 고딕"/></font>
    <font><b/><sz val="10"/><color rgb="FF1E40AF"/><name val="맑은 고딕"/></font>
    <font><b/><sz val="10"/><color rgb="FFDC2626"/><name val="맑은 고딕"/></font>
    <font><sz val="10"/><color rgb="FF64748B"/><name val="맑은 고딕"/></font>
    <font><b/><sz val="10"/><color rgb="FF4F46E5"/><name val="맑은 고딕"/></font>
    <font><sz val="10"/><color rgb="FF1E40AF"/><name val="맑은 고딕"/></font>
    <font><b/><sz val="10"/><color rgb="FF1E40AF"/><name val="맑은 고딕"/></font>
  </fonts>
  <fills count="7">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF1E293B"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF334155"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF8FAFC"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFEF3C7"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF15803D"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFE2E8F0"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFEF9C3"/></patternFill></fill>
  </fills>
  <borders count="3">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border>
      <left style="thin"><color rgb="FFCBD5E1"/></left>
      <right style="thin"><color rgb="FFCBD5E1"/></right>
      <top style="thin"><color rgb="FFCBD5E1"/></top>
      <bottom style="thin"><color rgb="FFCBD5E1"/></bottom>
      <diagonal/>
    </border>
    <border>
      <left style="thin"><color rgb="FF94A3B8"/></left>
      <right style="thin"><color rgb="FF94A3B8"/></right>
      <top style="medium"><color rgb="FF475569"/></top>
      <bottom style="thin"><color rgb="FF94A3B8"/></bottom>
      <diagonal/>
    </border>
  </borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="28">
    <!-- 0: 기본 -->
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <!-- 1: 타이틀 (A1:M1) -->
    <xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>
    <!-- 2: 테이블 헤더 좌측 -->
    <xf numFmtId="0" fontId="2" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>
    <!-- 3: 테이블 헤더 우측/중앙 -->
    <xf numFmtId="0" fontId="2" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <!-- 4: 일반 클럽명 (흰 배경, bold) -->
    <xf numFmtId="0" fontId="3" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>
    <!-- 5: 일반 클럽명 (줄무늬 #F8FAFC, bold) -->
    <xf numFmtId="0" fontId="3" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>
    <!-- 6: 일반 숫자 #,##0 (흰 배경) -->
    <xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <!-- 7: 일반 숫자 #,##0 (줄무늬) -->
    <xf numFmtId="164" fontId="0" fillId="4" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <!-- 8: 일반 비율 0.0% (흰 배경) -->
    <xf numFmtId="165" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <!-- 9: 일반 비율 0.0% (줄무늬) -->
    <xf numFmtId="165" fontId="0" fillId="4" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <!-- 10: 일반 소진율 0% (흰 배경) -->
    <xf numFmtId="166" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <!-- 11: 일반 소진율 0% (줄무늬) -->
    <xf numFmtId="166" fontId="0" fillId="4" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <!-- 12: 잔여금액 양수 (파란색, 흰 배경) -->
    <xf numFmtId="164" fontId="8" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <!-- 13: 잔여금액 양수 (파란색, 줄무늬) -->
    <xf numFmtId="164" fontId="8" fillId="4" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <!-- 14: 잔여금액 음수 (빨간색 bold, 흰 배경) -->
    <xf numFmtId="164" fontId="5" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <!-- 15: 100% 소진 행 클럽명 (노란 강조 배경, bold) -->
    <xf numFmtId="0" fontId="3" fillId="5" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>
    <!-- 16: 100% 소진 행 숫자 #,##0 (노란 강조 배경) -->
    <xf numFmtId="164" fontId="0" fillId="5" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <!-- 17: 100% 소진 행 비율 0.0% (노란 강조 배경) -->
    <xf numFmtId="165" fontId="0" fillId="5" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <!-- 18: 100% 소진율 배지 셀 (진녹색 배경, 흰 bold) -->
    <xf numFmtId="166" fontId="2" fillId="6" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <!-- 19: 비고 텍스트 (흰 배경) -->
    <xf numFmtId="0" fontId="7" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>
    <!-- 20: 비고 텍스트 (줄무늬) -->
    <xf numFmtId="0" fontId="7" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>
    <!-- 21: 비고 텍스트 (100% 소진 노란 배경) -->
    <xf numFmtId="0" fontId="7" fillId="5" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>
    <!-- 22: 총합계 텍스트 (회색 배경, 상단 굵은 테두리) -->
    <xf numFmtId="0" fontId="3" fillId="7" borderId="2" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>
    <!-- 23: 총합계 숫자 #,##0 -->
    <xf numFmtId="164" fontId="3" fillId="7" borderId="2" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <!-- 24: 총합계 비율 0.0% -->
    <xf numFmtId="165" fontId="3" fillId="7" borderId="2" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <!-- 25: 총합계 소진율 0% -->
    <xf numFmtId="166" fontId="3" fillId="7" borderId="2" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <!-- 26: 연구소 예산 행 라벨/빈셀 (연노랑 배경) -->
    <xf numFmtId="0" fontId="3" fillId="8" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>
    <!-- 27: 연구소 예산 행 금액 (연노랑 배경, bold 파랑) -->
    <xf numFmtId="164" fontId="4" fillId="8" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>
  </cellXfs>
  <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;
            // fills count 속성 정확히 9개로 보정
            const fixedStylesXml = stylesXml.replace('<fills count="7">', '<fills count="9">');
            zip.file('xl/styles.xml', fixedStylesXml);

            // 행/열별 스타일 인덱스 매핑 (A~N, 14열)
            const cols = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'N'];
            const styleMap = new Map();
            cols.forEach(c => styleMap.set(`${c}1`, 1));
            cols.forEach((c, idx) => styleMap.set(`${c}3`, (idx === 0 || idx === 13) ? 2 : 3));

            rows.forEach((r, i) => {
                const rowNum = 4 + i;
                const isExhausted = r.budget > 0 && r.burnRate >= 99.95;
                const zebra = i % 2 === 1;
                if (isExhausted) {
                    cols.forEach((c, idx) => {
                        let s = 16;
                        if (idx === 0) s = 15;
                        else if (idx === 2 || idx === 12) s = 17;
                        else if (idx === 6) s = 18; // 100% 소진율 진녹색 배지
                        else if (idx === 13) s = 21;
                        styleMap.set(`${c}${rowNum}`, s);
                    });
                } else {
                    cols.forEach((c, idx) => {
                        let s = zebra ? 7 : 6;
                        if (idx === 0) s = zebra ? 5 : 4;
                        else if (idx === 5) {
                            s = r.remaining < 0 ? 14 : (r.remaining > 0 ? (zebra ? 13 : 12) : (zebra ? 7 : 6));
                        } else if (idx === 2 || idx === 12) s = zebra ? 9 : 8;
                        else if (idx === 6) s = zebra ? 11 : 10;
                        else if (idx === 13) s = zebra ? 20 : 19;
                        styleMap.set(`${c}${rowNum}`, s);
                    });
                }
            });

            cols.forEach((c, idx) => {
                let s = 23;
                if (idx === 0 || idx === 13) s = 22;
                else if (idx === 2 || idx === 12) s = 24;
                else if (idx === 6) s = 25;
                styleMap.set(`${c}${totalRow1}`, s);
            });
            cols.forEach((c, idx) => {
                styleMap.set(`${c}${labTotalRow1}`, idx === 1 ? 23 : 26);
                styleMap.set(`${c}${labRemainRow1}`, idx === 1 ? 27 : 26);
            });
            // 연구소 총 예산 금액은 검정 bold(23) 대신 연노랑 배경(#FEF9C3) 위 검정 bold를 위해 27(파랑) vs 16(노랑검정) 구분
            styleMap.set(`B${labTotalRow1}`, 16);
            if (labRemainingBudget < 0) styleMap.set(`B${labRemainRow1}`, 14);

            let sheet1 = await zip.file('xl/worksheets/sheet1.xml').async('string');
            sheet1 = sheet1.replace(/<c r="([A-Z]+\d+)"([^>]*)>/g, (full, ref, attrs) => {
                const sIdx = styleMap.get(ref);
                if (sIdx === undefined) return full;
                const cleanAttrs = attrs.replace(/\s*s="\d+"/, '');
                return `<c r="${ref}" s="${sIdx}"${cleanAttrs}>`;
            });
            zip.file('xl/worksheets/sheet1.xml', sheet1);

            const styledBlob = await zip.generateAsync({
                type: 'blob',
                mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
            });
            const url = URL.createObjectURL(styledBlob);
            const a = document.createElement('a');
            a.href = url;
            a.download = fileName;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            setTimeout(() => URL.revokeObjectURL(url), 1000);
        } catch (err) {
            console.warn('스타일 적용 엑셀 생성 실패, 기본 다운로드로 폴백:', err);
            XLSX.writeFile(wb, fileName);
        }
    }

    document.getElementById('admin-interim-summary-btn')?.addEventListener('click', openInterimSummaryModal);
    document.getElementById('close-interim-summary-modal')?.addEventListener('click', closeInterimSummaryModal);
    document.getElementById('download-interim-excel-btn')?.addEventListener('click', downloadInterimSummaryExcel);
    document.getElementById('interim-summary-modal')?.addEventListener('click', (e) => {
        if (e.target.id === 'interim-summary-modal') closeInterimSummaryModal();
    });

    // app.js 클로저 외부 참조용 전역 노출 (ESC 키 핸들러 등)

    window.openInterimSummaryModal = openInterimSummaryModal;
    window.closeInterimSummaryModal = closeInterimSummaryModal;
};
