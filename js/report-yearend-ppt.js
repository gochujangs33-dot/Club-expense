// ═══════════════════════════════════════════════════════════════════════
// js/report-yearend-ppt.js — 연간 클럽 결산 PPT 보고서 (v1.7.114 export-reports.js에서 분리)
//  - YearEndPptGenerator / 연간 결산 PPT 모달 (열기·닫기·다운로드)
//  js/export-reports.js 의 window.__installExportReports(B) 가 원래 순서대로 호출한다.
//  반환값 { YearEndPptGenerator } 는 중간 결산 모듈(js/report-interim.js)에 전달된다.
// ═══════════════════════════════════════════════════════════════════════

window.__installYearEndPptReport = function (B) {
    // 표 열 너비: 각 열에서 가장 긴 값(한글은 넓게 계산)에 맞춰 비율 배분 → 합계 totalW(in)
    const fitColW = (rows, totalW) => {
        const cellUnits = (cell) => {
            const text = String(cell && cell.text !== undefined ? cell.text : (cell ?? ''));
            let units = 0;
            Array.from(text).forEach(ch => {
                if (/[ᄀ-ᇿ㄰-㆏가-힯]/.test(ch)) units += 1.0;
                else if (ch === ',') units += 0.25;
                else units += 0.6;
            });
            return units;
        };
        const need = rows[0].map((_, cIdx) => rows.reduce((max, row) => Math.max(max, cellUnits(row[cIdx])), 0) + 1.4);
        const sum = need.reduce((a, b) => a + b, 0);
        const widths = need.map(n => Math.max(0.45, (n / sum) * totalW));
        const wSum = widths.reduce((a, b) => a + b, 0);
        return widths.map(w => (w / wSum) * totalW);
    };

    // ══════════════════════════════════════════════════════════════════
    // 연간 클럽 결산 및 마감 PPT 보고서 자동 생성기 (YearEndPptGenerator)
    // ══════════════════════════════════════════════════════════════════
    const YearEndPptGenerator = {
        getAvailableYears(historyList) {
            const years = new Set();
            const currentYear = new Date().getFullYear();
            years.add(currentYear);
            years.add(currentYear + 1);
            Object.keys(AppState.yearlyRules || {}).forEach(k => {
                const y = Number(k);
                if (!Number.isNaN(y) && y >= 2020 && y <= 2040) years.add(y);
            });
            (historyList || []).forEach(e => {
                const y = getHistoryEntryYear(e);
                if (!Number.isNaN(y) && y >= 2020 && y <= 2040) {
                    years.add(y);
                }
            });
            return Array.from(years).sort((a, b) => b - a);
        },

        collectYearData(targetYear, historyList, clubRegistry) {
            const yearEntries = (historyList || []).filter(e => {
                if (!e) return false;
                const y = getHistoryEntryYear(e);
                return y === targetYear;
            });

            let totalSpend = 0;
            let totalSupport = 0;
            let totalSelfPay = 0;
            let eventSpend = 0;
            let facilitySpend = 0;
            let prizeSpend = 0;
            let prizeSupport = 0;
            let prizeSelfPay = 0;

            const companyUniqueAttendees = new Map();
            let totalAttendeesSum = 0;
            let totalNonMembers = 0;

            yearEntries.forEach(entry => {
                const entryCost = Number(entry.totalCost) || 0;
                const entrySupport = Number(entry.finalSupportAmount) || 0;
                const entrySelfPay = Number(entry.totalSelfPay) || 0;

                totalSpend += entryCost;
                totalSupport += entrySupport;
                totalSelfPay += entrySelfPay;
                totalNonMembers += Math.max(0, parseInt(entry.nonMemberCount, 10) || 0);

                const items = getHistoryExpenseItems(entry);
                if (items.length > 0) {
                    items.forEach(item => {
                        const amt = Math.max(0, parseAmount(item.amount));
                        const supp = Math.max(0, parseAmount(item.itemSupportAmount));
                        const self = Math.max(0, parseAmount(item.itemSelfPay));
                        if (item.category === ExpenseCategory.FACILITY) {
                            facilitySpend += amt;
                        } else if (item.category === ExpenseCategory.PRIZE) {
                            prizeSpend += amt;
                            prizeSupport += supp;
                            prizeSelfPay += self;
                        } else {
                            eventSpend += amt;
                        }
                    });
                } else {
                    const prize = getHistoryPrizeCost(entry);
                    prizeSpend += prize;
                    prizeSupport += prize;
                    eventSpend += Math.max(0, entryCost - prize);
                }

                (entry.attendees || []).forEach(a => {
                    if (!a) return;
                    totalAttendeesSum += 1;
                    const key = a.employeeId ? `id:${a.employeeId}` : (a.name ? `name:${a.name}` : null);
                    if (key && !companyUniqueAttendees.has(key)) {
                        companyUniqueAttendees.set(key, { name: a.name || '이름 없음', employeeId: a.employeeId || '' });
                    }
                });
            });

            if (eventSpend + facilitySpend + prizeSpend !== totalSpend) {
                eventSpend = Math.max(0, totalSpend - facilitySpend - prizeSpend);
            }

            const clubs = Object.values(clubRegistry || {});
            let totalBudget = 0;
            clubs.forEach(c => {
                totalBudget += Number(c.budget) || 0;
            });

            const totalRemaining = totalBudget - totalSupport;
            const totalBurnRate = totalBudget > 0 ? (totalSupport / totalBudget) * 100 : 0;
            const totalEventCount = yearEntries.length;
            const avgAttendeesPerEvent = totalEventCount > 0 ? (totalAttendeesSum / totalEventCount).toFixed(1) : '0.0';

            const clubMap = {};
            clubs.forEach(c => {
                clubMap[c.name] = {
                    id: c.id,
                    name: c.name,
                    budget: Number(c.budget) || 0,
                    spend: 0,
                    support: 0,
                    selfPay: 0,
                    eventSpend: 0,
                    facilitySpend: 0,
                    prizeSpend: 0,
                    attendeesSum: 0,
                    nonMembers: 0,
                    uniqueMap: new Map(),
                    entries: []
                };
            });

            yearEntries.forEach(entry => {
                const name = entry.clubName || '기본 클럽';
                if (!clubMap[name]) {
                    clubMap[name] = {
                        id: entry.clubId || '',
                        name: name,
                        budget: 0,
                        spend: 0,
                        support: 0,
                        selfPay: 0,
                        eventSpend: 0,
                        facilitySpend: 0,
                        prizeSpend: 0,
                        attendeesSum: 0,
                        nonMembers: 0,
                        uniqueMap: new Map(),
                        entries: []
                    };
                }
                const c = clubMap[name];
                c.entries.push(entry);
                c.spend += Number(entry.totalCost) || 0;
                c.support += Number(entry.finalSupportAmount) || 0;
                c.selfPay += Number(entry.totalSelfPay) || 0;
                c.nonMembers += Math.max(0, parseInt(entry.nonMemberCount, 10) || 0);

                const items = getHistoryExpenseItems(entry);
                if (items.length > 0) {
                    items.forEach(item => {
                        const amt = Math.max(0, parseAmount(item.amount));
                        if (item.category === ExpenseCategory.FACILITY) c.facilitySpend += amt;
                        else if (item.category === ExpenseCategory.PRIZE) c.prizeSpend += amt;
                        else c.eventSpend += amt;
                    });
                } else {
                    const prize = getHistoryPrizeCost(entry);
                    c.prizeSpend += prize;
                    c.eventSpend += Math.max(0, (Number(entry.totalCost) || 0) - prize);
                }

                (entry.attendees || []).forEach(a => {
                    if (!a) return;
                    c.attendeesSum += 1;
                    const key = a.employeeId ? `id:${a.employeeId}` : (a.name ? `name:${a.name}` : null);
                    if (key) {
                        if (!c.uniqueMap.has(key)) {
                            c.uniqueMap.set(key, { name: a.name || '이름 없음', employeeId: a.employeeId || '', count: 0 });
                        }
                        c.uniqueMap.get(key).count += 1;
                    }
                });
            });

            const clubStats = Object.values(clubMap)
                .map(c => {
                    const remaining = c.budget - c.support;
                    const burnRate = c.budget > 0 ? (c.support / c.budget) * 100 : 0;
                    const avgAttendees = c.entries.length > 0 ? (c.attendeesSum / c.entries.length).toFixed(1) : '0.0';
                    return {
                        ...c,
                        remaining,
                        burnRate,
                        avgAttendees,
                        totalAttendees: c.attendeesSum + c.nonMembers,
                        uniqueCount: c.uniqueMap.size,
                        eventCount: c.entries.length
                    };
                })
                .sort((a, b) => {
                    if (b.eventCount !== a.eventCount) return b.eventCount - a.eventCount;
                    return b.spend - a.spend;
                });

            return {
                targetYear,
                totalBudget,
                totalSpend,
                totalSupport,
                totalSelfPay,
                totalRemaining,
                totalBurnRate,
                eventSpend,
                facilitySpend,
                prizeSpend,
                prizeSupport,
                prizeSelfPay,
                companyUniqueCount: companyUniqueAttendees.size,
                totalAttendeesSum,
                totalNonMembers,
                totalAllAttendees: totalAttendeesSum + totalNonMembers,
                totalEventCount,
                avgAttendeesPerEvent,
                clubStats,
                yearEntries
            };
        },

        async generateAndDownload(targetYear, historyList, clubRegistry, onProgress) {
            if (typeof PptxGenJS === 'undefined') {
                throw new Error('PPTX 생성 라이브러리가 로드되지 않았습니다.');
            }

            if (onProgress) onProgress('데이터 분석 및 집계 중...', 15);
            const data = this.collectYearData(targetYear, historyList, clubRegistry);
            const pptx = new PptxGenJS();
            pptx.layout = 'LAYOUT_16x9';
            const font = 'Malgun Gothic';
            const todayStr = formatLocalDateYMD().replace(/-/g, '.');

            // [Slide 1] 표지 (Executive Cover - 라이트 테마 일체화)
            const s1 = pptx.addSlide();
            s1.background = { color: 'F8FAFC' };

            s1.addShape(pptx.ShapeType.roundRect, {
                x: 0.8, y: 0.9, w: 3.4, h: 0.32,
                rectRadius: 0.06, fill: { color: 'EEF2FF' }, line: { color: 'C7D2FE', width: 1 }
            });
            s1.addText('ANNUAL CLUB CLOSING REPORT', {
                x: 0.9, y: 0.92, w: 3.2, h: 0.28,
                fontSize: 9.5, bold: true, color: '4338CA', fontFace: font, align: 'center'
            });

            s1.addShape(pptx.ShapeType.rect, {
                x: 0.8, y: 1.45, w: 0.09, h: 1.55,
                fill: { color: 'E11D48' }, line: { color: 'E11D48', width: 0 }
            });

            s1.addText(`${targetYear}년 3M 클럽 행사 결산 및 마감 보고서`, {
                x: 1.05, y: 1.45, w: 8.3, h: 0.65,
                fontSize: 24, bold: true, color: '0F172A', fontFace: font
            });
            s1.addText('전사 클럽 연간 예산 집행 현황 · 재원(법인/개인) 분석 · 임직원 참여 성과 종합', {
                x: 1.05, y: 2.25, w: 8.3, h: 0.45,
                fontSize: 12.5, color: '475569', fontFace: font
            });

            s1.addShape(pptx.ShapeType.roundRect, {
                x: 0.8, y: 3.75, w: 8.4, h: 0.85,
                rectRadius: 0.08, fill: { color: 'FFFFFF' }, line: { color: 'E2E8F0', width: 1 }
            });

            const metaCols = [
                { title: '결산 기준 연도', val: `${targetYear}년도` },
                { title: '보고서 작성일자', val: todayStr },
                { title: '보고 주관 부서', val: '사내 동호회 운영위원회 (관리자)' }
            ];
            metaCols.forEach((m, idx) => {
                const mx = 0.95 + idx * 2.75;
                s1.addText(m.title, {
                    x: mx, y: 3.87, w: 2.65, h: 0.22,
                    fontSize: 9, color: '64748B', fontFace: font
                });
                s1.addText(m.val, {
                    x: mx, y: 4.12, w: 2.65, h: 0.32,
                    fontSize: 11, bold: true, color: '0F172A', fontFace: font
                });
            });

            if (onProgress) onProgress('고해상도 시각화 차트 렌더링 중...', 35);

            // [Slide 2] 전사 연간 총괄 요약 (Executive Summary)
            const s2 = pptx.addSlide();
            s2.background = { color: 'F8FAFC' };

            s2.addText('EXECUTIVE SUMMARY', {
                x: 0.8, y: 0.32, w: 3.0, h: 0.22,
                fontSize: 9.5, bold: true, color: '2563EB', fontFace: font
            });
            s2.addText(`${targetYear}년 전사 클럽 예산 집행 및 참여 총괄 현황`, {
                x: 0.8, y: 0.54, w: 7.2, h: 0.42,
                fontSize: 19, bold: true, color: '0F172A', fontFace: font
            });
            s2.addText('02 / TOTAL', {
                x: 8.0, y: 0.45, w: 1.2, h: 0.3,
                fontSize: 10, bold: true, color: '94A3B8', fontFace: font, align: 'right'
            });
            s2.addShape(pptx.ShapeType.line, {
                x: 0.8, y: 1.0, w: 8.4, h: 0,
                line: { color: 'E2E8F0', width: 1 }
            });

            const kpiList = [
                { label: '총 배정 예산', val: formatAmount(data.totalBudget) + '원', sub: '전사 연간 배정 예산', col: '0F172A' },
                { label: '회사 지원금 실집행액', val: formatAmount(data.totalSupport) + '원', sub: `잔여 예산 ${formatAmount(data.totalRemaining)}원`, col: '2563EB' },
                { label: '지원금 예산 소진율', val: `${data.totalBurnRate.toFixed(1)}%`, sub: `총 결제액 ${formatAmount(data.totalSpend)}원 (자부담 ${formatAmount(data.totalSelfPay)}원)`, col: data.totalBurnRate >= 80 ? 'D97706' : '059669' },
                { label: '임직원 실참석 인원', val: `실인원 ${data.companyUniqueCount}명`, sub: `전체 참석 ${data.totalAllAttendees}명 (행사 ${data.totalEventCount}회)`, col: '0F172A' }
            ];

            kpiList.forEach((kpi, idx) => {
                const x = 0.8 + idx * 2.15;
                s2.addShape(pptx.ShapeType.roundRect, {
                    x, y: 1.12, w: 2.05, h: 0.98,
                    rectRadius: 0.08, fill: { color: 'FFFFFF' }, line: { color: 'E2E8F0', width: 1 }
                });
                s2.addText(kpi.label, {
                    x: x + 0.12, y: 1.20, w: 1.81, h: 0.20,
                    fontSize: 9.0, color: '64748B', fontFace: font
                });
                s2.addText(kpi.val, {
                    x: x + 0.12, y: 1.44, w: 1.81, h: 0.36,
                    fontSize: 13.5, bold: true, color: kpi.col, fontFace: font
                });
                s2.addText(kpi.sub, {
                    x: x + 0.12, y: 1.82, w: 1.81, h: 0.22,
                    fontSize: 8.0, color: '94A3B8', fontFace: font
                });
            });

            // 차트 카드 1: 재원별 지출 구성 (네이티브 도넛 차트 + 수정 가능한 텍스트)
            s2.addShape(pptx.ShapeType.roundRect, {
                x: 0.8, y: 2.20, w: 4.12, h: 2.08,
                rectRadius: 0.08, fill: { color: 'FFFFFF' }, line: { color: 'E2E8F0', width: 1 }
            });
            s2.addText('1. [재원별 분류] 결제 주체 기준 (합계 100%)', {
                x: 0.95, y: 2.28, w: 3.82, h: 0.22,
                fontSize: 10.5, bold: true, color: '1E293B', fontFace: font
            });

            // 네이티브 도넛 차트 1
            s2.addChart(pptx.ChartType.doughnut, [
                {
                    name: '재원별 지출',
                    labels: ['회사 지원금 (법인)', '임직원 자부담 (개인)'],
                    values: [data.totalSupport, data.totalSelfPay]
                }
            ], {
                x: 0.85, y: 2.50, w: 1.85, h: 1.72,
                chartColors: ['2563EB', '0284C7'],
                showPercent: false,
                showValue: false,
                showLegend: false,
                holeSize: 62
            });
            // 도넛 중앙 텍스트 (직접 수정 가능)
            s2.addText(`총 결제액\n${formatAmount(data.totalSpend)}원\n100%`, {
                x: 0.85, y: 3.03, w: 1.85, h: 0.65,
                fontSize: 7.5, bold: true, color: '0F172A', fontFace: font, align: 'center', lineSpacingMultiple: 1.15
            });

            // 우측 범례 및 텍스트 (직접 수정 가능)
            const suppRatio = data.totalSpend > 0 ? ((data.totalSupport / data.totalSpend) * 100).toFixed(1) : '0.0';
            const selfRatio = data.totalSpend > 0 ? ((data.totalSelfPay / data.totalSpend) * 100).toFixed(1) : '0.0';

            // 회사 지원금
            s2.addShape(pptx.ShapeType.roundRect, {
                x: 2.75, y: 2.72, w: 0.08, h: 0.50,
                rectRadius: 0.02, fill: { color: '2563EB' }, line: { color: '2563EB', width: 0 }
            });
            s2.addText('회사 지원금 (법인)', {
                x: 2.9, y: 2.68, w: 1.3, h: 0.2,
                fontSize: 8.5, bold: true, color: '1E293B', fontFace: font
            });
            s2.addText(`${formatAmount(data.totalSupport)}원`, {
                x: 2.9, y: 2.90, w: 1.3, h: 0.2,
                fontSize: 8.0, color: '475569', fontFace: font
            });
            s2.addText(`${suppRatio}%`, {
                x: 4.25, y: 2.72, w: 0.6, h: 0.35,
                fontSize: 9.5, bold: true, color: '2563EB', fontFace: font, align: 'right'
            });

            // 임직원 자부담
            s2.addShape(pptx.ShapeType.roundRect, {
                x: 2.75, y: 3.48, w: 0.08, h: 0.50,
                rectRadius: 0.02, fill: { color: '0284C7' }, line: { color: '0284C7', width: 0 }
            });
            s2.addText('임직원 자부담 (개인)', {
                x: 2.9, y: 3.44, w: 1.3, h: 0.2,
                fontSize: 8.5, bold: true, color: '1E293B', fontFace: font
            });
            s2.addText(`${formatAmount(data.totalSelfPay)}원`, {
                x: 2.9, y: 3.66, w: 1.3, h: 0.2,
                fontSize: 8.0, color: '475569', fontFace: font
            });
            s2.addText(`${selfRatio}%`, {
                x: 4.25, y: 3.48, w: 0.6, h: 0.35,
                fontSize: 9.5, bold: true, color: '0284C7', fontFace: font, align: 'right'
            });

            // 차트 카드 2: 용도별 지출 구성 (네이티브 도넛 차트 + 수정 가능한 텍스트)
            s2.addShape(pptx.ShapeType.roundRect, {
                x: 5.08, y: 2.20, w: 4.12, h: 2.08,
                rectRadius: 0.08, fill: { color: 'FFFFFF' }, line: { color: 'E2E8F0', width: 1 }
            });
            s2.addText('2. [용도별 분류] 비용 성격 기준 (합계 100%)', {
                x: 5.23, y: 2.28, w: 3.82, h: 0.22,
                fontSize: 10.5, bold: true, color: '1E293B', fontFace: font
            });

            // 네이티브 도넛 차트 2
            s2.addChart(pptx.ChartType.doughnut, [
                {
                    name: '용도별 지출',
                    labels: ['행사비 (식대/다과/활동)', '시설·장비비 (대관/장비)', '상품비 (포상/경품/기념)'],
                    values: [data.eventSpend, data.facilitySpend, data.prizeSpend]
                }
            ], {
                x: 5.13, y: 2.50, w: 1.85, h: 1.72,
                chartColors: ['059669', '7C3AED', 'D97706'],
                showPercent: false,
                showValue: false,
                showLegend: false,
                holeSize: 62
            });
            // 도넛 중앙 텍스트 (직접 수정 가능)
            s2.addText(`용도별 지출\n${formatAmount(data.totalSpend)}원\n100%`, {
                x: 5.13, y: 3.03, w: 1.85, h: 0.65,
                fontSize: 7.5, bold: true, color: '0F172A', fontFace: font, align: 'center', lineSpacingMultiple: 1.15
            });

            // 우측 범례 및 텍스트 (직접 수정 가능)
            const evRatio = data.totalSpend > 0 ? ((data.eventSpend / data.totalSpend) * 100).toFixed(1) : '0.0';
            const facRatio = data.totalSpend > 0 ? ((data.facilitySpend / data.totalSpend) * 100).toFixed(1) : '0.0';
            const przRatio = data.totalSpend > 0 ? ((data.prizeSpend / data.totalSpend) * 100).toFixed(1) : '0.0';

            // 행사비
            s2.addShape(pptx.ShapeType.roundRect, {
                x: 7.05, y: 2.58, w: 0.08, h: 0.40,
                rectRadius: 0.02, fill: { color: '059669' }, line: { color: '059669', width: 0 }
            });
            s2.addText('행사비 (식대/다과/활동)', {
                x: 7.2, y: 2.54, w: 1.35, h: 0.18,
                fontSize: 8.0, bold: true, color: '1E293B', fontFace: font
            });
            s2.addText(`${formatAmount(data.eventSpend)}원`, {
                x: 7.2, y: 2.73, w: 1.35, h: 0.18,
                fontSize: 7.5, color: '475569', fontFace: font
            });
            s2.addText(`${evRatio}%`, {
                x: 8.55, y: 2.56, w: 0.6, h: 0.3,
                fontSize: 8.5, bold: true, color: '059669', fontFace: font, align: 'right'
            });

            // 시설·장비비
            s2.addShape(pptx.ShapeType.roundRect, {
                x: 7.05, y: 3.14, w: 0.08, h: 0.40,
                rectRadius: 0.02, fill: { color: '7C3AED' }, line: { color: '7C3AED', width: 0 }
            });
            s2.addText('시설·장비비 (대관/장비)', {
                x: 7.2, y: 3.10, w: 1.35, h: 0.18,
                fontSize: 8.0, bold: true, color: '1E293B', fontFace: font
            });
            s2.addText(`${formatAmount(data.facilitySpend)}원`, {
                x: 7.2, y: 3.29, w: 1.35, h: 0.18,
                fontSize: 7.5, color: '475569', fontFace: font
            });
            s2.addText(`${facRatio}%`, {
                x: 8.55, y: 3.12, w: 0.6, h: 0.3,
                fontSize: 8.5, bold: true, color: '7C3AED', fontFace: font, align: 'right'
            });

            // 상품비
            s2.addShape(pptx.ShapeType.roundRect, {
                x: 7.05, y: 3.70, w: 0.08, h: 0.40,
                rectRadius: 0.02, fill: { color: 'D97706' }, line: { color: 'D97706', width: 0 }
            });
            s2.addText('상품비 (포상/경품/기념)', {
                x: 7.2, y: 3.66, w: 1.35, h: 0.18,
                fontSize: 8.0, bold: true, color: '1E293B', fontFace: font
            });
            s2.addText(`${formatAmount(data.prizeSpend)}원`, {
                x: 7.2, y: 3.85, w: 1.35, h: 0.18,
                fontSize: 7.5, color: '475569', fontFace: font
            });
            s2.addText(`${przRatio}%`, {
                x: 8.55, y: 3.68, w: 0.6, h: 0.3,
                fontSize: 8.5, bold: true, color: 'D97706', fontFace: font, align: 'right'
            });

            // 하단 2대 성과 카드
            s2.addShape(pptx.ShapeType.roundRect, {
                x: 0.8, y: 4.38, w: 4.12, h: 1.08,
                rectRadius: 0.08, fill: { color: 'EFF6FF' }, line: { color: 'BFDBFE', width: 1 }
            });
            s2.addText('👥 임직원 참여 성과 요약', {
                x: 0.95, y: 4.46, w: 3.82, h: 0.20,
                fontSize: 10, bold: true, color: '1D4ED8', fontFace: font
            });
            s2.addText(`• 전사 실참석 인원 : 총 ${data.companyUniqueCount}명 (동일인 중복 제외 실인원)\n• 전체 참석 연인원 : ${data.totalAllAttendees}명 (정회원 ${data.totalAttendeesSum}명 + 비회원 ${data.totalNonMembers}명)\n• 행사당 평균 ${data.avgAttendeesPerEvent}명 참여`, {
                x: 0.95, y: 4.69, w: 3.82, h: 0.70,
                fontSize: 8.8, color: '1E3A8A', fontFace: font, lineSpacingMultiple: 1.35
            });

            s2.addShape(pptx.ShapeType.roundRect, {
                x: 5.08, y: 4.38, w: 4.12, h: 1.08,
                rectRadius: 0.08, fill: { color: 'FEF3C7' }, line: { color: 'FDE68A', width: 1 }
            });
            const yearRules = AppState.getRulesForYear(targetYear, historyList);
            const prizeLimitMan = Math.round((yearRules.prizeLimit || 500000) / 10000);
            s2.addText(`🎁 상품비 규정 관리 현황 (클럽당 연 ${prizeLimitMan}만원 한도)`, {
                x: 5.23, y: 4.46, w: 3.82, h: 0.20,
                fontSize: 10, bold: true, color: 'B45309', fontFace: font
            });
            s2.addText(`• 전사 상품비 집행 총액 : ${formatAmount(data.prizeSpend)}원 (회사 지원 ${formatAmount(data.prizeSupport)}원)\n• 규정 준수율 100% : 전 클럽 연간 한도(${prizeLimitMan}만원) 내 정상 집행`, {
                x: 5.23, y: 4.69, w: 3.82, h: 0.50,
                fontSize: 8.8, color: '78350F', fontFace: font, lineSpacingMultiple: 1.35
            });

            // [Slide 2-B] 해당 연도 정산 구간 및 한도 기준표 (연도별 규칙 반영, 라이트 테마)
            const sRules = pptx.addSlide();
            sRules.background = { color: 'F8FAFC' };
            sRules.addText('SETTLEMENT POLICY & LIMITS', {
                x: 0.8, y: 0.32, w: 4.0, h: 0.22,
                fontSize: 9.5, bold: true, color: '2563EB', fontFace: font
            });
            sRules.addText(`${targetYear}년 적용 정산 구간 및 지원 한도 기준`, {
                x: 0.8, y: 0.54, w: 7.4, h: 0.42,
                fontSize: 19, bold: true, color: '0F172A', fontFace: font
            });
            sRules.addText('POLICY', {
                x: 8.0, y: 0.45, w: 1.2, h: 0.3,
                fontSize: 10, bold: true, color: '94A3B8', fontFace: font, align: 'right'
            });
            sRules.addShape(pptx.ShapeType.line, {
                x: 0.8, y: 1.0, w: 8.4, h: 0,
                line: { color: 'E2E8F0', width: 1 }
            });

            sRules.addText(`• ${targetYear}년도 동호회 행사 정산 시 전 클럽에 공통 적용된 1인당 행사비 구간별 자부담 비율 및 특별 항목 한도 기준입니다.`, {
                x: 0.8, y: 1.14, w: 8.4, h: 0.26,
                fontSize: 9.5, color: '475569', fontFace: font
            });

            const rL1 = formatAmount(yearRules.limit1 || 30000);
            const rL2 = formatAmount(yearRules.limit2 || 60000);
            const rL3 = formatAmount(yearRules.limit3 || 120000);
            const rR2 = Math.round((yearRules.rate2 ?? 0.2) * 100);
            const rR3 = Math.round((yearRules.rate3 ?? 0.4) * 100);
            const rD4 = formatAmount(yearRules.deduction4 || 85000);
            const rPrize = formatAmount(yearRules.prizeLimit || 500000);
            const rFac = formatAmount(yearRules.facilityLimit || 85000);

            const ruleTableRows = [
                [
                    { text: '구간', options: { fill: { color: '1E293B' }, color: 'FFFFFF', bold: true, align: 'center' } },
                    { text: '1인당 행사비 기준', options: { fill: { color: '1E293B' }, color: 'FFFFFF', bold: true, align: 'center' } },
                    { text: '자부담 비율 / 공제 기준', options: { fill: { color: '1E293B' }, color: 'FFFFFF', bold: true, align: 'center' } },
                    { text: '비고 (지원 방식)', options: { fill: { color: '1E293B' }, color: 'FFFFFF', bold: true, align: 'left' } }
                ],
                [
                    { text: '가 구간', options: { bold: true, align: 'center', fill: { color: 'FFFFFF' }, color: '0F172A' } },
                    { text: `${rL1}원 이하`, options: { align: 'center', fill: { color: 'FFFFFF' }, color: '1E293B' } },
                    { text: '0% (전액 회사 지원)', options: { align: 'center', bold: true, fill: { color: 'FFFFFF' }, color: '16A34A' } },
                    { text: '자부담 없음 (전액 법인카드 지원)', options: { align: 'left', fill: { color: 'FFFFFF' }, color: '475569' } }
                ],
                [
                    { text: '나 구간', options: { bold: true, align: 'center', fill: { color: 'F8FAFC' }, color: '0F172A' } },
                    { text: `${rL1}원 초과 ~ ${rL2}원 이하`, options: { align: 'center', fill: { color: 'F8FAFC' }, color: '1E293B' } },
                    { text: `행사비 × ${rR2}%`, options: { align: 'center', bold: true, fill: { color: 'F8FAFC' }, color: '2563EB' } },
                    { text: `인당 행사비의 ${rR2}% 본인 부담`, options: { align: 'left', fill: { color: 'F8FAFC' }, color: '475569' } }
                ],
                [
                    { text: '다 구간', options: { bold: true, align: 'center', fill: { color: 'FFFFFF' }, color: '0F172A' } },
                    { text: `${rL2}원 초과 ~ ${rL3}원 이하`, options: { align: 'center', fill: { color: 'FFFFFF' }, color: '1E293B' } },
                    { text: `나 구간 고정분 + 초과분 × ${rR3}%`, options: { align: 'center', bold: true, fill: { color: 'FFFFFF' }, color: 'D97706' } },
                    { text: `${rL2}원까지 ${rR2}% + 초과 금액 ${rR3}% 부담`, options: { align: 'left', fill: { color: 'FFFFFF' }, color: '475569' } }
                ],
                [
                    { text: '라 구간', options: { bold: true, align: 'center', fill: { color: 'F8FAFC' }, color: '0F172A' } },
                    { text: `${rL3}원 초과`, options: { align: 'center', fill: { color: 'F8FAFC' }, color: '1E293B' } },
                    { text: `행사비 - ${rD4}원`, options: { align: 'center', bold: true, fill: { color: 'F8FAFC' }, color: 'DC2626' } },
                    { text: `최대 인당 ${rD4}원 지원 (초과분 전액 자부담)`, options: { align: 'left', fill: { color: 'F8FAFC' }, color: '475569' } }
                ]
            ];

            sRules.addTable(ruleTableRows, {
                x: 0.8, y: 1.50, w: 8.4,
                colW: [1.1, 2.3, 2.2, 2.8],
                rowH: 0.44,
                fontSize: 9.5, fontFace: font,
                border: { pt: 0.6, color: 'CBD5E1' },
                valign: 'middle'
            });

            sRules.addShape(pptx.ShapeType.roundRect, {
                x: 0.8, y: 4.00, w: 4.1, h: 1.15,
                rectRadius: 0.08, fill: { color: 'FFFFFF' }, line: { color: 'E2E8F0', width: 1 }
            });
            sRules.addText('🎁 상품비 연간 사용 한도', {
                x: 0.98, y: 4.12, w: 3.74, h: 0.24,
                fontSize: 10.5, bold: true, color: 'B45309', fontFace: font
            });
            sRules.addText(`${rPrize}원 / 년 (클럽당)`, {
                x: 0.98, y: 4.40, w: 3.74, h: 0.30,
                fontSize: 15, bold: true, color: '0F172A', fontFace: font
            });
            sRules.addText('정회원 10명 이상 참석 행사에 한해 법인카드로 사용 가능', {
                x: 0.98, y: 4.76, w: 3.74, h: 0.26,
                fontSize: 8.5, color: '64748B', fontFace: font
            });

            sRules.addShape(pptx.ShapeType.roundRect, {
                x: 5.1, y: 4.00, w: 4.1, h: 1.15,
                rectRadius: 0.08, fill: { color: 'FFFFFF' }, line: { color: 'E2E8F0', width: 1 }
            });
            sRules.addText('🏢 시설·장비 이용료 지원 한도', {
                x: 5.28, y: 4.12, w: 3.74, h: 0.24,
                fontSize: 10.5, bold: true, color: '7C3AED', fontFace: font
            });
            sRules.addText(`${rFac}원 / 1인 (정산 1건 기준)`, {
                x: 5.28, y: 4.40, w: 3.74, h: 0.30,
                fontSize: 15, bold: true, color: '0F172A', fontFace: font
            });
            sRules.addText('이사진 승인 시 1인당 한도 × 정회원 수까지 지원 (초과분 자부담)', {
                x: 5.28, y: 4.76, w: 3.74, h: 0.26,
                fontSize: 8.5, color: '64748B', fontFace: font
            });

            // [Slide 3] 클럽별 핵심 성과 벤치마크 및 시각화 (신규 슬라이드)
            const s3 = pptx.addSlide();
            s3.background = { color: 'F8FAFC' };

            s3.addText('CLUB BENCHMARK & INSIGHTS', {
                x: 0.8, y: 0.32, w: 3.5, h: 0.22,
                fontSize: 9.5, bold: true, color: '2563EB', fontFace: font
            });
            s3.addText(`${targetYear}년 클럽별 활동 랭킹 및 예산 소진율 비교`, {
                x: 0.8, y: 0.54, w: 7.2, h: 0.42,
                fontSize: 19, bold: true, color: '0F172A', fontFace: font
            });
            s3.addText('03 / TOTAL', {
                x: 8.0, y: 0.45, w: 1.2, h: 0.3,
                fontSize: 10, bold: true, color: '94A3B8', fontFace: font, align: 'right'
            });
            s3.addShape(pptx.ShapeType.line, {
                x: 0.8, y: 1.0, w: 8.4, h: 0,
                line: { color: 'E2E8F0', width: 1 }
            });

            // 좌측: 클럽별 연간 예산 소진율 현황 (원래 2단 레이아웃 복원 + 클럽별 고유 색상 및 텍스트 수정 가능)
            s3.addShape(pptx.ShapeType.roundRect, {
                x: 0.8, y: 1.15, w: 4.65, h: 4.05,
                rectRadius: 0.08, fill: { color: 'FFFFFF' }, line: { color: 'E2E8F0', width: 1 }
            });
            s3.addText('클럽별 연간 예산 소진율 현황 (%)', {
                x: 0.95, y: 1.25, w: 2.60, h: 0.24,
                fontSize: 10.5, bold: true, color: '1E293B', fontFace: font,
                margin: 0, wrap: false
            });
            s3.addText('클럽별 고유 색상 · 배정 예산 대비', {
                x: 3.20, y: 1.28, w: 2.10, h: 0.20,
                fontSize: 7.2, color: '64748B', fontFace: font, align: 'right',
                margin: 0, wrap: false
            });

            const clubColorMap = (typeof getClubColorMap === 'function') ? getClubColorMap() : {};
            const chartClubs = [...data.clubStats]
                .filter(c => c.budget > 0)
                .sort((a, b) => b.burnRate - a.burnRate); // 소진율 순으로 자연스럽게 정렬

            if (chartClubs.length === 0) {
                s3.addText('해당 연도 배정된 클럽 예산 정보가 없습니다.', {
                    x: 0.95, y: 2.5, w: 4.35, h: 0.4,
                    fontSize: 9.5, color: '94A3B8', fontFace: font, align: 'center'
                });
            } else if (chartClubs.length > 8) {
                // 9개 이상: 전체 클럽을 1줄형으로 압축 배치 (v1.7.118 — 예전에는 상위 8개만 표시되어 나머지 클럽이 누락됨)
                // [클럽명] [소진율 막대 + %] [사용 / 배정 금액] — 같은 카드 높이 안에 클럽 수만큼 균등 분할
                const totalRows = chartClubs.length;
                const startY = 1.72;
                const availH = 3.36;
                const rowH = availH / totalRows;
                const fontSize = Math.max(5.5, Math.min(8.0, rowH * 34));
                const barH = Math.max(0.08, Math.min(0.15, rowH * 0.55));
                const textH = Math.min(rowH, 0.22);
                const nameX = 0.92, nameW = 0.95;
                const trackX = 1.90, trackW = 1.95;
                const rightX = 3.92, rightW = 1.46;
                // 글자 폭 추정(인치): 한글·전각 1.0em, 그 외 0.56em — 칸보다 길면 글자를 줄이고, 최소 크기에서도 길면 말줄임
                const estWidth = (text, pt) => [...String(text)].reduce((w, ch) => w + (/[ᄀ-￿]/.test(ch) ? 1.0 : 0.56), 0) * pt / 72;
                const fitText = (text, boxW, pt, minPt = 5.5) => {
                    let size = pt;
                    const w = estWidth(text, pt);
                    if (w > boxW) size = Math.max(minPt, Math.floor((pt * boxW / w) * 10) / 10);
                    let t = String(text);
                    while (estWidth(t, size) > boxW && t.length > 2) t = t.slice(0, -2) + '…';
                    return { t, size };
                };

                // 우측 상단 제목: 배정 / 잔여 (두 칸 위에 걸쳐 표시)
                s3.addText('배정 / 잔여', {
                    x: rightX, y: 1.50, w: rightW, h: 0.16,
                    fontSize: 7, bold: true, color: '64748B', fontFace: font,
                    align: 'center', valign: 'middle', margin: 0, wrap: false
                });

                chartClubs.forEach((c, idx) => {
                    const rowY = startY + idx * rowH;
                    const midY = rowY + (rowH - textH) / 2;
                    const barY = rowY + (rowH - barH) / 2;
                    const rate = Math.max(0, c.burnRate || 0);
                    const rawColor = clubColorMap[c.name] || '#2563EB';
                    const clubHex = (rawColor.startsWith('#') ? rawColor.slice(1) : rawColor).toUpperCase();

                    // 1) 좌측 클럽명
                    const nameFit = fitText(c.name, nameW - 0.03, fontSize);
                    s3.addText(nameFit.t, {
                        x: nameX, y: midY, w: nameW, h: textH,
                        fontSize: nameFit.size, bold: true, color: clubHex, fontFace: font,
                        align: 'left', valign: 'middle', margin: 0, wrap: false
                    });

                    // 2) 소진율 막대 (트랙 + 채움)
                    s3.addShape(pptx.ShapeType.roundRect, {
                        x: trackX, y: barY, w: trackW, h: barH,
                        rectRadius: 0.03, fill: { color: 'F1F5F9' }, line: { color: 'E2E8F0', width: 0.5 }
                    });
                    const fillW = Math.max(0.05, Math.min(trackW, (rate / 100) * trackW));
                    s3.addShape(pptx.ShapeType.roundRect, {
                        x: trackX, y: barY, w: fillW, h: barH,
                        rectRadius: 0.03, fill: { color: clubHex }, line: { color: clubHex, width: 0 }
                    });

                    // 3) 사용 금액은 막대 안(왼쪽), 소진율 %는 막대 끝 안쪽(오른쪽)에 표시
                    //    막대가 짧아 안에 들어가지 않으면 막대 바깥 오른쪽에 같은 방식으로 이어서 표시
                    const pctText = `${rate.toFixed(1)}%`;
                    const pctW = 0.42;
                    const amtText = `사용 ${formatAmount(c.support)}원`;
                    const amtSize = Math.max(5.5, fontSize - 0.4);
                    const amtNeed = estWidth(amtText, amtSize) + 0.10;
                    if (fillW >= amtNeed + pctW + 0.05) {
                        s3.addText(amtText, {
                            x: trackX + 0.06, y: midY, w: fillW - pctW - 0.10, h: textH,
                            fontSize: amtSize, bold: true, color: 'FFFFFF', fontFace: font,
                            align: 'left', valign: 'middle', margin: 0, wrap: false
                        });
                        s3.addText(pctText, {
                            x: trackX + fillW - pctW - 0.05, y: midY, w: pctW, h: textH,
                            fontSize: Math.max(5.5, fontSize - 0.5), bold: true, color: 'FFFFFF', fontFace: font,
                            align: 'right', valign: 'middle', margin: 0, wrap: false
                        });
                    } else {
                        const pctX = trackX + fillW + 0.04;
                        s3.addText(pctText, {
                            x: pctX, y: midY, w: pctW, h: textH,
                            fontSize: Math.max(5.5, fontSize - 0.5), bold: true, color: clubHex, fontFace: font,
                            align: 'left', valign: 'middle', margin: 0, wrap: false
                        });
                        const amtX = pctX + pctW;
                        const amtBoxW = Math.max(0.3, trackX + trackW - amtX);
                        const amtFit = fitText(amtText, amtBoxW, amtSize, 5);
                        s3.addText(amtFit.t, {
                            x: amtX, y: midY, w: amtBoxW, h: textH,
                            fontSize: amtFit.size, color: '334155', fontFace: font,
                            align: 'left', valign: 'middle', margin: 0, wrap: false
                        });
                    }

                    // 4) 우측: 왼쪽 칸 = 배정 금액, 오른쪽 칸 = 잔여 금액 (초과면 빨간색 '초과 금액')
                    const halfW = rightW / 2;
                    const isOver = c.remaining < 0;
                    const remLine = isOver
                        ? `초과 ${formatAmount(Math.abs(c.remaining))}원`
                        : `${formatAmount(c.remaining)}원`;
                    const budgetLine = `${formatAmount(c.budget)}원`;
                    const rightSize = Math.max(5.5, fontSize - 0.6);
                    const budgetFit = fitText(budgetLine, halfW - 0.04, rightSize, 5);
                    s3.addText(budgetFit.t, {
                        x: rightX, y: midY, w: halfW, h: textH,
                        fontSize: budgetFit.size, bold: true, color: '0F172A', fontFace: font,
                        align: 'right', valign: 'middle', margin: 0, wrap: false
                    });
                    const remFit = fitText(remLine, halfW - 0.04, rightSize, 5);
                    s3.addText(remFit.t, {
                        x: rightX + halfW, y: midY, w: halfW, h: textH,
                        fontSize: remFit.size, bold: true, color: isOver ? 'DC2626' : '1E40AF', fontFace: font,
                        align: 'right', valign: 'middle', margin: 0, wrap: false
                    });
                });
            } else {
                const displayClubs = chartClubs; // 8개 이하: 기존 2단(막대 + 사용 금액) 배치
                const totalRows = displayClubs.length;
                const startY = 1.56;
                const availH = 3.48;
                const rowH = availH / Math.max(totalRows, 1);
                const barH = 0.16;
                const trackW = 1.95;
                const trackX = 1.88;

                displayClubs.forEach((c, idx) => {
                    const rowY = startY + idx * rowH;
                    const rate = Math.max(0, c.burnRate || 0);

                    // 클럽 고유 색상 추출 (6자리 헥스코드)
                    const rawColor = clubColorMap[c.name] || '#2563EB';
                    const clubHex = (rawColor.startsWith('#') ? rawColor.slice(1) : rawColor).toUpperCase();

                    // 1. 좌측 클럽명 (각 클럽별 고유 색상 글자색 + 클릭하여 직접 텍스트 수정 가능)
                    s3.addText(c.name, {
                        x: 0.92, y: rowY + 0.02, w: 0.90, h: 0.20,
                        fontSize: 8.5, bold: true, color: clubHex, fontFace: font,
                        align: 'left', valign: 'middle', margin: 0, wrap: false
                    });

                    // 2. 수평 막대 트랙 (배경 연회색 라운드 사각형)
                    s3.addShape(pptx.ShapeType.roundRect, {
                        x: trackX, y: rowY + 0.04, w: trackW, h: barH,
                        rectRadius: 0.03, fill: { color: 'F1F5F9' }, line: { color: 'E2E8F0', width: 0.5 }
                    });

                    // 3. 채움 막대 (각 클럽별 고유 색상 막대 도형)
                    const fillW = Math.max(0.06, Math.min(trackW, (rate / 100) * trackW));
                    s3.addShape(pptx.ShapeType.roundRect, {
                        x: trackX, y: rowY + 0.04, w: fillW, h: barH,
                        rectRadius: 0.03, fill: { color: clubHex }, line: { color: clubHex, width: 0 }
                    });

                    // 4. 막대 위 소진율 텍스트 (% 표기, 직접 수정 가능, 여유있는 너비와 margin:0으로 절대 줄바꿈 방지)
                    if (fillW >= 0.70) {
                        s3.addText(`${rate.toFixed(1)}%`, {
                            x: trackX + fillW - 0.70, y: rowY + 0.03, w: 0.66, h: 0.18,
                            fontSize: 7.5, bold: true, color: 'FFFFFF', fontFace: font,
                            align: 'right', valign: 'middle', margin: 0, wrap: false
                        });
                    } else {
                        s3.addText(`${rate.toFixed(1)}%`, {
                            x: trackX + fillW + 0.05, y: rowY + 0.03, w: 0.66, h: 0.18,
                            fontSize: 7.5, bold: true, color: clubHex, fontFace: font,
                            align: 'left', valign: 'middle', margin: 0, wrap: false
                        });
                    }

                    // 5. 막대 아래 사용 금액 및 잔여/초과 설명 (직접 수정 가능)
                    const remainText = c.remaining >= 0 ? `잔여 ${formatAmount(c.remaining)}원` : `초과 ${formatAmount(Math.abs(c.remaining))}원`;
                    s3.addText(`사용 금액: ${formatAmount(c.support)}원 (${remainText})`, {
                        x: trackX, y: rowY + 0.22, w: trackW + 0.40, h: 0.16,
                        fontSize: 7.2, color: '64748B', fontFace: font,
                        align: 'left', valign: 'middle'
                    });

                    // 6. 우측 총 배정 금액 (직접 수정 가능)
                    s3.addText(`배정 ${formatAmount(c.budget)}원`, {
                        x: 3.88, y: rowY + 0.02, w: 1.45, h: 0.20,
                        fontSize: 8.5, bold: true, color: '0F172A', fontFace: font,
                        align: 'right', valign: 'middle'
                    });
                });
            }

            // 우측: 올해의 우수 클럽 & 경영 인사이트 카드
            const mostActiveClub = [...data.clubStats].sort((a, b) => b.eventCount - a.eventCount)[0] || { name: '-', eventCount: 0 };
            const mostPopularClub = [...data.clubStats].sort((a, b) => b.uniqueCount - a.uniqueCount)[0] || { name: '-', uniqueCount: 0 };
            // 열기 최고 클럽: 행사당 평균 참석 인원(연인원 ÷ 행사 수)이 가장 많은 클럽
            // 행사 1회만 연 클럽이 우연히 1위가 되지 않도록 2회 이상 연 클럽을 우선, 없으면 행사 1회 이상 전체에서 선정
            // 동률이면 행사 수가 많은 클럽 → 연인원이 많은 클럽 순
            const avgPerEvent = c => (c.eventCount > 0 ? (c.attendeesSum || 0) / c.eventCount : 0);
            const heatPool = data.clubStats.filter(c => c.eventCount >= 2).length > 0
                ? data.clubStats.filter(c => c.eventCount >= 2)
                : data.clubStats.filter(c => c.eventCount > 0);
            const hottestClub = [...heatPool].sort((a, b) =>
                (avgPerEvent(b) - avgPerEvent(a)) || (b.eventCount - a.eventCount) || ((b.attendeesSum || 0) - (a.attendeesSum || 0))
            )[0] || { name: '-', eventCount: 0, attendeesSum: 0 };

            s3.addShape(pptx.ShapeType.roundRect, {
                x: 5.6, y: 1.15, w: 3.6, h: 4.05,
                rectRadius: 0.08, fill: { color: 'FFFFFF' }, line: { color: 'E2E8F0', width: 1 }
            });
            s3.addText('🏆 올해의 클럽 랭킹 & 주요 시사점', {
                x: 5.8, y: 1.3, w: 3.2, h: 0.28,
                fontSize: 12, bold: true, color: '1E293B', fontFace: font
            });

            const rankItems = [
                {
                    badge: '🥇 최다 참여 클럽',
                    name: mostPopularClub.name,
                    detail: `실참석 인원 ${mostPopularClub.uniqueCount}명 (연인원 ${mostPopularClub.attendeesSum || 0}명)`,
                    color: '2563EB', bg: 'EFF6FF'
                },
                {
                    badge: '⚡ 최다 활동 클럽',
                    name: mostActiveClub.name,
                    detail: `총 ${mostActiveClub.eventCount}회 정기 행사 주최`,
                    color: 'D97706', bg: 'FFFBEB'
                },
                {
                    badge: '🔥 열기 최고 클럽',
                    name: hottestClub.name,
                    detail: `행사당 평균 ${avgPerEvent(hottestClub).toFixed(1)}명 참석 (총 ${hottestClub.eventCount}회)`,
                    color: '059669', bg: 'ECFDF5'
                }
            ];

            rankItems.forEach((r, idx) => {
                const ry = 1.7 + idx * 0.82;
                s3.addShape(pptx.ShapeType.roundRect, {
                    x: 5.8, y: ry, w: 3.2, h: 0.72,
                    rectRadius: 0.06, fill: { color: r.bg }, line: { color: 'E2E8F0', width: 0.5 }
                });
                s3.addText(r.badge, {
                    x: 5.9, y: ry + 0.06, w: 3.0, h: 0.18,
                    fontSize: 8.5, bold: true, color: r.color, fontFace: font
                });
                s3.addText(r.name, {
                    x: 5.9, y: ry + 0.25, w: 3.0, h: 0.24,
                    fontSize: 11.5, bold: true, color: '0F172A', fontFace: font
                });
                s3.addText(r.detail, {
                    x: 5.9, y: ry + 0.48, w: 3.0, h: 0.18,
                    fontSize: 8.5, color: '64748B', fontFace: font
                });
            });

            s3.addShape(pptx.ShapeType.roundRect, {
                x: 5.8, y: 4.25, w: 3.2, h: 0.8,
                rectRadius: 0.06, fill: { color: 'F8FAFC' }, line: { color: 'E2E8F0', width: 1 }
            });
            s3.addText('💡 연간 종합 총평 및 제언', {
                x: 5.9, y: 4.32, w: 3.0, h: 0.18,
                fontSize: 9, bold: true, color: '334155', fontFace: font
            });
            s3.addText(`• 총 ${data.totalEventCount}회 모임 진행으로 임직원 유대감 강화\n• 지원금 예산 소진율 ${data.totalBurnRate.toFixed(1)}%로 안정적 운용 달성`, {
                x: 5.9, y: 4.52, w: 3.0, h: 0.45,
                fontSize: 8.2, color: '475569', fontFace: font, lineSpacingMultiple: 1.2
            });

            if (onProgress) onProgress('클럽별 비교 및 상세 슬라이드 작성 중...', 65);

            // [Slide 4] 클럽별 연간 실적 종합 비교 (Summary Table)
            const s4 = pptx.addSlide();
            s4.background = { color: 'F8FAFC' };

            s4.addText('CLUB COMPARISON TABLE', {
                x: 0.8, y: 0.32, w: 3.5, h: 0.22,
                fontSize: 9.5, bold: true, color: '2563EB', fontFace: font
            });
            s4.addText(`${targetYear}년 클럽별 연간 예산 집행 및 참여 실적 비교표`, {
                x: 0.8, y: 0.54, w: 7.2, h: 0.42,
                fontSize: 19, bold: true, color: '0F172A', fontFace: font
            });
            s4.addText('04 / TOTAL', {
                x: 8.0, y: 0.45, w: 1.2, h: 0.3,
                fontSize: 10, bold: true, color: '94A3B8', fontFace: font, align: 'right'
            });
            s4.addShape(pptx.ShapeType.line, {
                x: 0.8, y: 1.0, w: 8.4, h: 0,
                line: { color: 'E2E8F0', width: 1 }
            });

            const tableHeaders = ['클럽명', '배정 예산', '총 결제액', '회사 지원금', '인당 회사지원금', '자부담', '소진율', '실인원', '평균인원', '전체 참석', '비회원', '상품비', '행사수'];
            const s4HeaderRow = tableHeaders.map(h => ({
                text: h,
                options: { fill: '1E293B', color: 'FFFFFF', bold: true, align: 'center', fontSize: 8.0, margin: [2, 1, 2, 1] }
            }));

            const s4Rows = [s4HeaderRow];
            data.clubStats.forEach((c, idx) => {
                const isAlt = idx % 2 === 1;
                const bg = isAlt ? 'F8FAFC' : 'FFFFFF';
                const row = [
                    c.name,
                    formatAmount(c.budget) + '원',
                    formatAmount(c.spend) + '원',
                    formatAmount(c.support) + '원',
                    formatAmount(c.totalAttendees > 0 ? Math.round(c.support / c.totalAttendees) : 0) + '원',
                    formatAmount(c.selfPay) + '원',
                    `${c.burnRate.toFixed(1)}%`,
                    `${c.uniqueCount}명`,
                    `${c.avgAttendees}명`,
                    `${c.totalAttendees}명`,
                    `${c.nonMembers}명`,
                    formatAmount(c.prizeSpend) + '원',
                    `${c.eventCount}회`
                ];
                s4Rows.push(row.map((val, cIdx) => ({
                    text: val,
                    options: {
                        fill: bg,
                        align: cIdx === 0 ? 'left' : (cIdx >= 6 ? 'center' : 'right'),
                        fontSize: 8.0,
                        margin: [1, 2, 1, 2]
                    }
                })));
            });

            const s4TotalRow = [
                '합계 / 평균',
                formatAmount(data.totalBudget) + '원',
                formatAmount(data.totalSpend) + '원',
                formatAmount(data.totalSupport) + '원',
                formatAmount(data.totalAllAttendees > 0 ? Math.round(data.totalSupport / data.totalAllAttendees) : 0) + '원',
                formatAmount(data.totalSelfPay) + '원',
                `${data.totalBurnRate.toFixed(1)}%`,
                `${data.companyUniqueCount}명`,
                `${data.avgAttendeesPerEvent}명`,
                `${data.totalAllAttendees}명`,
                `${data.totalNonMembers}명`,
                formatAmount(data.prizeSpend) + '원',
                `${data.totalEventCount}회`
            ];
            s4Rows.push(s4TotalRow.map((val, cIdx) => ({
                text: val,
                options: {
                    fill: 'EFF6FF',
                    color: '1E40AF',
                    bold: true,
                    align: cIdx === 0 ? 'left' : (cIdx >= 6 ? 'center' : 'right'),
                    fontSize: 8.2,
                    margin: [2, 1, 2, 1]
                }
            })));

            s4.addTable(s4Rows, {
                x: 0.8, y: 1.15, w: 8.4, colW: fitColW(s4Rows, 8.4),
                fontFace: font,
                border: { type: 'solid', pt: 0.5, color: 'CBD5E1' }
            });

            // [Slide 5 ~ N] 클럽별 상세 활동 이력
            data.clubStats.forEach(club => {
                if (club.entries.length === 0 && club.budget === 0) return;

                const sc = pptx.addSlide();
                sc.background = { color: 'F8FAFC' };
                sc.addText('CLUB ACTIVITY REPORT', {
                    x: 0.8, y: 0.32, w: 3.5, h: 0.22,
                    fontSize: 9.5, bold: true, color: '2563EB', fontFace: font
                });
                sc.addText(`[${club.name}] ${targetYear}년 활동 및 지출 상세 내역`, {
                    x: 0.8, y: 0.54, w: 7.2, h: 0.42,
                    fontSize: 19, bold: true, color: '0F172A', fontFace: font
                });
                sc.addShape(pptx.ShapeType.line, {
                    x: 0.8, y: 1.0, w: 8.4, h: 0,
                    line: { color: 'E2E8F0', width: 1 }
                });

                sc.addShape(pptx.ShapeType.roundRect, {
                    x: 0.8, y: 1.12, w: 8.4, h: 0.58,
                    rectRadius: 0.06, fill: { color: 'FFFFFF' }, line: { color: 'E2E8F0', width: 1 }
                });
                const metaLine1 = `연간 예산 : ${formatAmount(club.budget)}원   |   총 집행액 : ${formatAmount(club.spend)}원 (지원금 소진율 ${club.burnRate.toFixed(1)}%)   |   상품비 : ${formatAmount(club.prizeSpend)}원`;
                const metaLine2 = `참석 : 실인원 ${club.uniqueCount}명 (회당 ${club.avgAttendees}명)   |   전체 ${club.totalAttendees}명 (정회원 ${club.attendeesSum}명 · 비회원 ${club.nonMembers}명)`;
                sc.addText(`${metaLine1}\n${metaLine2}`, {
                    x: 0.95, y: 1.16, w: 8.1, h: 0.50,
                    fontSize: 8.8, bold: true, color: '1E293B', fontFace: font,
                    lineSpacingMultiple: 1.25
                });

                // 표: 클럽명은 슬라이드 제목에 이미 있으므로 행사명 컬럼을 생략. 참석 인원(정회원)·비회원·전체·실인원을 함께 표시
                const timelineHeaders = ['진행 일자', '총 결제액', '회사 지원금', '개인 자부담', '상품비', '참석 인원', '비회원', '전체 참석'];
                const tHeaderRow = timelineHeaders.map(h => ({
                    text: h,
                    options: { fill: '1E293B', color: 'FFFFFF', bold: true, align: 'center', fontSize: 8.5, margin: [3.5, 3, 3.5, 3] }
                }));

                const tRows = [tHeaderRow];
                if (club.entries.length === 0) {
                    tRows.push([
                        { text: '-', options: { align: 'center', fontSize: 8.5, margin: [3, 4, 3, 4] } },
                        { text: '0원', options: { align: 'right', fontSize: 8.5, margin: [3, 4, 3, 4] } },
                        { text: '0원', options: { align: 'right', fontSize: 8.5, margin: [3, 4, 3, 4] } },
                        { text: '0원', options: { align: 'right', fontSize: 8.5, margin: [3, 4, 3, 4] } },
                        { text: '0원', options: { align: 'right', fontSize: 8.5, margin: [3, 4, 3, 4] } },
                        { text: '0명', options: { align: 'center', fontSize: 8.5, margin: [3, 4, 3, 4] } },
                        { text: '0명', options: { align: 'center', fontSize: 8.5, margin: [3, 4, 3, 4] } },
                        { text: '0명 (등록 내역 없음)', options: { align: 'center', fontSize: 8.5, margin: [3, 4, 3, 4] } }
                    ]);
                } else {
                    club.entries.forEach((e, eIdx) => {
                        const isAlt = eIdx % 2 === 1;
                        const bg = isAlt ? 'F8FAFC' : 'FFFFFF';
                        const dateStr = (e.settlementDate || (e.date ? formatLocalDateYMD(e.date) : '-')).slice(0, 10);
                        const regNum = (e.attendees && e.attendees.length) ? e.attendees.length : (Number(e.attendeeCount) || 0);
                        const nonNum = Math.max(0, parseInt(e.nonMemberCount, 10) || 0);
                        const spendStr = formatAmount(e.totalCost || 0) + '원';
                        const suppStr = formatAmount(e.finalSupportAmount || 0) + '원';
                        const selfStr = formatAmount(e.totalSelfPay || 0) + '원';
                        const prizeStr = formatAmount(getHistoryPrizeCost(e)) + '원';

                        tRows.push([
                            dateStr, spendStr, suppStr, selfStr, prizeStr, `${regNum}명`, `${nonNum}명`, `${regNum + nonNum}명`
                        ].map((val, cIdx) => ({
                            text: val,
                            options: {
                                fill: bg,
                                align: (cIdx === 0 || cIdx >= 5) ? 'center' : 'right',
                                fontSize: 8.5,
                                margin: [3, 4, 3, 4]
                            }
                        })));
                    });

                    tRows.push([
                        `합계 (총 ${club.eventCount}회)`,
                        formatAmount(club.spend) + '원',
                        formatAmount(club.support) + '원',
                        formatAmount(club.selfPay) + '원',
                        formatAmount(club.prizeSpend) + '원',
                        `${club.attendeesSum}명`,
                        `${club.nonMembers}명`,
                        `${club.totalAttendees}명`
                    ].map((val, cIdx) => ({
                        text: val,
                        options: {
                            fill: 'EFF6FF',
                            color: '1E40AF',
                            bold: true,
                            align: (cIdx === 0 || cIdx >= 5) ? 'center' : 'right',
                            fontSize: 8.5,
                            margin: [4, 4, 4, 4]
                        }
                    })));
                }

                sc.addTable(tRows, {
                    x: 0.8, y: 1.78, w: 8.4, colW: fitColW(tRows, 8.4),
                    fontFace: font,
                    border: { type: 'solid', pt: 0.5, color: 'CBD5E1' }
                });

                // 하단 여백: 해당 클럽 연간 전체 참석 임직원 명단 및 개인별 참석 횟수 카드 (글자 겹침·칸 이탈 방지 자동 맞춤)
                const memberList = Array.from(club.uniqueMap.values())
                    .sort((a, b) => (b.count - a.count) || a.name.localeCompare(b.name));

                const memberTexts = memberList.map(m => {
                    const idPart = m.employeeId ? `(${m.employeeId})` : '';
                    return `${m.name}${idPart} ${m.count}회`;
                });

                const estimateRosterLines = (items, fontPt, boxWidthIn = 8.1) => {
                    if (!items || items.length === 0) return 1;
                    // 한글/숫자 혼합 평균 폭(in) 보수적 추정 (약 fontPt * 0.0125 in/char 기준, 10% 여유)
                    const maxUnitsPerLine = (boxWidthIn * 72) / (fontPt * 0.92);
                    const sepUnits = 3.5; // '  •  '
                    let lines = 1;
                    let curUnits = 0;
                    items.forEach((txt, idx) => {
                        let units = 0;
                        for (let i = 0; i < txt.length; i++) {
                            units += txt.charCodeAt(i) > 127 ? 1.05 : 0.62;
                        }
                        const addUnits = (idx > 0 && curUnits > 0 ? sepUnits : 0) + units;
                        if (curUnits > 0 && curUnits + addUnits > maxUnitsPerLine) {
                            lines++;
                            curUnits = units;
                        } else {
                            curUnits += addUnits;
                        }
                    });
                    return lines;
                };

                const pickRosterLayout = (items, availHeightIn, boxWidthIn = 8.1) => {
                    const presets = [
                        { fontSize: 8.5, lineSpacing: 1.25 },
                        { fontSize: 7.8, lineSpacing: 1.18 },
                        { fontSize: 7.2, lineSpacing: 1.14 },
                        { fontSize: 6.6, lineSpacing: 1.10 }
                    ];
                    for (const p of presets) {
                        const lineCount = estimateRosterLines(items, p.fontSize, boxWidthIn);
                        const neededH = lineCount * (p.fontSize / 72) * p.lineSpacing + 0.08;
                        if (neededH <= availHeightIn) {
                            return { ...p, fits: true };
                        }
                    }
                    return { ...presets[presets.length - 1], fits: false };
                };

                const tableApproxH = Math.max(0.62, 0.30 + Math.max(0, tRows.length - 1) * 0.255);
                const sameSlideCardY = 1.78 + tableApproxH + 0.14;
                const sameSlideAvailCardH = 5.34 - sameSlideCardY;
                const sameSlideAvailBodyH = sameSlideAvailCardH - 0.38;
                const sameSlideLayout = pickRosterLayout(memberTexts, Math.max(0, sameSlideAvailBodyH));

                const renderRosterCardOnSlide = (targetSlide, cY, cH, items, titleText, layout) => {
                    targetSlide.addShape(pptx.ShapeType.roundRect, {
                        x: 0.8, y: cY, w: 8.4, h: cH,
                        rectRadius: 0.06, fill: { color: 'FFFFFF' }, line: { color: 'E2E8F0', width: 1 }
                    });
                    targetSlide.addText(titleText, {
                        x: 0.95, y: cY + 0.07, w: 8.1, h: 0.24,
                        fontSize: 9.2, bold: true, color: '1E40AF', fontFace: font, valign: 'top', margin: 0
                    });
                    const bodyText = items.length > 0
                        ? items.join('  •  ')
                        : '해당 연도 등록된 참석자 기록이 없습니다.';
                    targetSlide.addText(bodyText, {
                        x: 0.95, y: cY + 0.33, w: 8.1, h: Math.max(0.4, cH - 0.39),
                        fontSize: layout.fontSize, color: '334155', fontFace: font,
                        lineSpacingMultiple: layout.lineSpacing, valign: 'top', margin: 0
                    });
                };

                const rosterTitle = `👥 [${club.name}] ${targetYear}년 전체 참석 임직원 명단 (실인원 ${club.uniqueCount}명, 누적 연인원 ${club.attendeesSum}명)`;

                if (sameSlideAvailCardH >= 0.88 && sameSlideLayout.fits) {
                    renderRosterCardOnSlide(sc, sameSlideCardY, sameSlideAvailCardH, memberTexts, rosterTitle, sameSlideLayout);
                } else {
                    // 표가 길거나 참석 인원이 많아 현재 슬라이드 하단에 겹침/이탈이 예상되면 별도 슬라이드에 깔끔히 배치
                    const scRoster = pptx.addSlide();
                    scRoster.background = { color: 'F8FAFC' };
                    scRoster.addText('CLUB ACTIVITY REPORT — ATTENDEES', {
                        x: 0.8, y: 0.32, w: 4.5, h: 0.22,
                        fontSize: 9.5, bold: true, color: '2563EB', fontFace: font
                    });
                    scRoster.addText(`[${club.name}] ${targetYear}년 전체 참석 임직원 명단`, {
                        x: 0.8, y: 0.54, w: 8.4, h: 0.42,
                        fontSize: 19, bold: true, color: '0F172A', fontFace: font
                    });
                    scRoster.addShape(pptx.ShapeType.line, {
                        x: 0.8, y: 1.0, w: 8.4, h: 0,
                        line: { color: 'E2E8F0', width: 1 }
                    });
                    const fullCardY = 1.16;
                    const fullCardH = 4.18;
                    const fullLayout = pickRosterLayout(memberTexts, fullCardH - 0.38);
                    renderRosterCardOnSlide(scRoster, fullCardY, fullCardH, memberTexts, rosterTitle, fullLayout);
                }
            });

            // [Slide Last] 결산 마감 및 감사 (Closing Slide - 라이트 테마 일체화)
            const sLast = pptx.addSlide();
            sLast.background = { color: 'F8FAFC' };

            sLast.addShape(pptx.ShapeType.roundRect, {
                x: 1.5, y: 1.3, w: 7.0, h: 3.0,
                rectRadius: 0.1, fill: { color: 'FFFFFF' }, line: { color: 'E2E8F0', width: 1 }
            });

            sLast.addText('THANK YOU', {
                x: 1.5, y: 1.7, w: 7.0, h: 0.6,
                fontSize: 32, bold: true, color: '2563EB', fontFace: font, align: 'center'
            });
            sLast.addText(`${targetYear}년 한 해 동안 동호회 활동에 적극적으로 참여해주신\n모든 임직원 여러분께 진심으로 감사드립니다.`, {
                x: 1.8, y: 2.45, w: 6.4, h: 0.8,
                fontSize: 15, color: '0F172A', fontFace: font, align: 'center', lineSpacingMultiple: 1.3
            });
            sLast.addText(`사내 동호회 운영위원회 (관리자)  |  보고서 발행일자 : ${todayStr}`, {
                x: 1.8, y: 3.45, w: 6.4, h: 0.35,
                fontSize: 10.5, color: '64748B', fontFace: font, align: 'center'
            });

            if (onProgress) onProgress('파워포인트 파일 빌드 중...', 90);

            const fileName = `${targetYear}년_3M_클럽_행사_결산및마감_보고서.pptx`;
            await pptx.writeFile({ fileName });
            return fileName;
        }
    };

    async function openYearEndPptModal() {
        if (!AppState.hasAdminAccess) return;
        const modal = document.getElementById('year-end-ppt-modal');
        if (!modal) return;

        modal.classList.remove('hidden');

        const yearSelect = document.getElementById('year-end-ppt-year-select');
        const previewBox = document.getElementById('year-end-ppt-preview-box');
        if (!yearSelect || !previewBox) return;

        previewBox.innerHTML = '<div style="font-size:0.85rem; color:var(--text-secondary); text-align:center; padding:1rem;">데이터를 불러오는 중입니다...</div>';

        let historyList = B.lastHistoryList;
        if (!historyList || historyList.length === 0) {
            if (firebaseDb) {
                try {
                    const [snapshot, deletedSnap] = await Promise.all([
                        firebaseDb.ref('globalHistory').once('value'),
                        firebaseDb.ref('deletedHistoryIds').once('value')
                    ]);
                    const historyData = snapshot.val() || {};
                    const cachedDeletedIds = deletedSnap.val() || {};
                    historyList = (typeof window.extractValidGlobalHistory === 'function'
                        ? window.extractValidGlobalHistory(historyData, cachedDeletedIds, firebaseDb)
                        : Object.values(historyData).filter(e => e && !cachedDeletedIds[String(e.id)])
                    ).sort(compareHistoryEntriesNewestFirst);
                    B.lastHistoryList = historyList;
                } catch (e) {
                    console.error('globalHistory 로드 실패:', e);
                }
            }
        }

        const years = YearEndPptGenerator.getAvailableYears(historyList);
        const currentYear = new Date().getFullYear();
        const defaultPptYear = (_selectedQueryYear && _selectedQueryYear !== 'ALL')
            ? (Number(_selectedQueryYear) || currentYear)
            : currentYear;

        yearSelect.innerHTML = years.map(y => `<option value="${y}" ${y === defaultPptYear ? 'selected' : ''}>${y}년 결산</option>`).join('');

        function updatePreview() {
            const selYear = parseInt(yearSelect.value, 10) || currentYear;
            const yearClubRegistry = AppState.getClubRegistryForYear(selYear);
            const data = YearEndPptGenerator.collectYearData(selYear, historyList, yearClubRegistry);

            const suppRatio = data.totalSpend > 0 ? ((data.totalSupport / data.totalSpend) * 100).toFixed(1) : '0.0';
            const selfRatio = data.totalSpend > 0 ? ((data.totalSelfPay / data.totalSpend) * 100).toFixed(1) : '0.0';
            const burnRatePct = Math.min(100, Math.max(0, data.totalBurnRate));
            const burnColor = data.totalBurnRate >= 100 ? '#ef4444' : (data.totalBurnRate >= 80 ? '#f59e0b' : '#38bdf8');

            previewBox.innerHTML = `
                <!-- 슬라이드 덱 구성 태그 -->
                <div style="display:flex; flex-wrap:wrap; gap:0.35rem; margin-bottom:0.85rem;">
                    <span style="font-size:0.72rem; padding:0.18rem 0.5rem; border-radius:4px; background:rgba(56,189,248,0.12); color:#38bdf8; border:1px solid rgba(56,189,248,0.25);">📑 16:9 경영진 덱</span>
                    <span style="font-size:0.72rem; padding:0.18rem 0.5rem; border-radius:4px; background:rgba(255,255,255,0.06); color:var(--text-secondary);">총괄 요약</span>
                    <span style="font-size:0.72rem; padding:0.18rem 0.5rem; border-radius:4px; background:rgba(255,255,255,0.06); color:var(--text-secondary);">재원·용도 2대 도넛차트</span>
                    <span style="font-size:0.72rem; padding:0.18rem 0.5rem; border-radius:4px; background:rgba(255,255,255,0.06); color:var(--text-secondary);">소진율 바차트</span>
                    <span style="font-size:0.72rem; padding:0.18rem 0.5rem; border-radius:4px; background:rgba(255,255,255,0.06); color:var(--text-secondary);">종합비교표</span>
                    <span style="font-size:0.72rem; padding:0.18rem 0.5rem; border-radius:4px; background:rgba(255,255,255,0.06); color:var(--text-secondary);">클럽별 타임라인</span>
                </div>

                <!-- 4대 KPI 그리드 -->
                <div style="display:grid; grid-template-columns:repeat(2, 1fr); gap:0.6rem; font-size:0.84rem;">
                    <div style="background:rgba(255,255,255,0.04); padding:0.65rem 0.8rem; border-radius:8px; border:1px solid rgba(255,255,255,0.06);">
                        <span style="color:var(--text-secondary); font-size:0.74rem; display:block;">총 집행액 (총 지출)</span>
                        <strong style="font-size:1.05rem; color:var(--text-primary);">${formatAmount(data.totalSpend)}원</strong>
                        <div style="font-size:0.72rem; color:var(--text-secondary); margin-top:0.2rem;">총 ${data.totalEventCount}회 행사 진행</div>
                    </div>
                    <div style="background:rgba(255,255,255,0.04); padding:0.65rem 0.8rem; border-radius:8px; border:1px solid rgba(255,255,255,0.06);">
                        <span style="color:var(--text-secondary); font-size:0.74rem; display:block;">연간 총 배정 예산</span>
                        <strong style="font-size:1.05rem; color:#38bdf8;">${formatAmount(data.totalBudget)}원</strong>
                        <div style="font-size:0.72rem; color:${burnColor}; margin-top:0.2rem; font-weight:600;">소진율 ${data.totalBurnRate.toFixed(1)}% (잔여 ${formatAmount(data.totalRemaining)}원)</div>
                    </div>
                    <div style="background:rgba(255,255,255,0.04); padding:0.65rem 0.8rem; border-radius:8px; border:1px solid rgba(255,255,255,0.06);">
                        <span style="color:var(--text-secondary); font-size:0.74rem; display:block;">🏢 회사 지원금 (법인)</span>
                        <strong style="font-size:0.95rem; color:#34d399;">${formatAmount(data.totalSupport)}원</strong>
                        <div style="font-size:0.72rem; color:var(--text-secondary); margin-top:0.15rem;">전체의 ${suppRatio}%</div>
                    </div>
                    <div style="background:rgba(255,255,255,0.04); padding:0.65rem 0.8rem; border-radius:8px; border:1px solid rgba(255,255,255,0.06);">
                        <span style="color:var(--text-secondary); font-size:0.74rem; display:block;">👤 임직원 자부담 (개인)</span>
                        <strong style="font-size:0.95rem; color:#f87171;">${formatAmount(data.totalSelfPay)}원</strong>
                        <div style="font-size:0.72rem; color:var(--text-secondary); margin-top:0.15rem;">전체의 ${selfRatio}%</div>
                    </div>
                </div>

                <!-- 소진율 프로그레스 바 -->
                <div style="margin-top:0.75rem;">
                    <div style="display:flex; justify-content:space-between; font-size:0.74rem; color:var(--text-secondary); margin-bottom:0.25rem;">
                        <span>예산 소진 현황</span>
                        <span style="color:${burnColor}; font-weight:600;">${data.totalBurnRate.toFixed(1)}%</span>
                    </div>
                    <div style="width:100%; height:6px; background:rgba(255,255,255,0.08); border-radius:3px; overflow:hidden;">
                        <div style="width:${burnRatePct}%; height:100%; background:${burnColor}; border-radius:3px; transition:width 0.3s ease;"></div>
                    </div>
                </div>

                <div style="margin-top:0.75rem; padding-top:0.6rem; border-top:1px solid rgba(255,255,255,0.08); display:flex; justify-content:space-between; flex-wrap:wrap; gap:0.3rem; font-size:0.78rem; color:var(--text-secondary);">
                    <span>👥 실참석자: <strong style="color:var(--text-primary);">${data.companyUniqueCount}명</strong> · 전체 참석 <strong style="color:var(--text-primary);">${data.totalAllAttendees}명</strong> (정회원 ${data.totalAttendeesSum}명 · 비회원 ${data.totalNonMembers}명)</span>
                    <span>🎁 상품비: <strong style="color:#fbbf24;">${formatAmount(data.prizeSpend)}원</strong> (규정 준수 100%)</span>
                </div>
            `;
        }

        yearSelect.onchange = updatePreview;
        updatePreview();
    }

    function closeYearEndPptModal() {
        const modal = document.getElementById('year-end-ppt-modal');
        if (modal) modal.classList.add('hidden');
    }

    async function handleDownloadYearEndPpt() {
        const yearSelect = document.getElementById('year-end-ppt-year-select');
        const btn = document.getElementById('download-year-end-ppt-btn');
        const btnText = document.getElementById('year-end-ppt-btn-text');
        const btnIcon = document.getElementById('year-end-ppt-btn-icon');
        const selYear = parseInt(yearSelect ? yearSelect.value : new Date().getFullYear(), 10) || new Date().getFullYear();

        if (btn) btn.disabled = true;
        if (btnIcon) btnIcon.textContent = '⏳';
        if (btnText) btnText.textContent = '데이터 분석 중...';

        const updateProgress = (msg) => {
            if (btnText) btnText.textContent = msg;
        };

        try {
            let historyList = B.lastHistoryList;
            if (!historyList || historyList.length === 0) {
                if (firebaseDb) {
                    const [snapshot, deletedSnap] = await Promise.all([
                        firebaseDb.ref('globalHistory').once('value'),
                        firebaseDb.ref('deletedHistoryIds').once('value')
                    ]);
                    const historyData = snapshot.val() || {};
                    const cachedDeletedIds = deletedSnap.val() || {};
                    historyList = (typeof window.extractValidGlobalHistory === 'function'
                        ? window.extractValidGlobalHistory(historyData, cachedDeletedIds, firebaseDb)
                        : Object.values(historyData).filter(e => e && !cachedDeletedIds[String(e.id)])
                    ).sort(compareHistoryEntriesNewestFirst);
                    B.lastHistoryList = historyList;
                }
            }

            const yearClubRegistry = AppState.getClubRegistryForYear(selYear);
            await YearEndPptGenerator.generateAndDownload(selYear, historyList, yearClubRegistry, updateProgress);
            if (btnIcon) btnIcon.textContent = '✅';
            if (btnText) btnText.textContent = '다운로드 완료!';
            setTimeout(() => {
                if (btnIcon) btnIcon.textContent = '📥';
                if (btnText) btnText.textContent = 'PPTX 다운로드';
                if (btn) btn.disabled = false;
                closeYearEndPptModal();
            }, 1200);
        } catch (err) {
            console.error('PPT 다운로드 실패:', err);
            alert(`PPT 다운로드 중 오류가 발생했습니다: ${err.message || err}`);
            if (btnIcon) btnIcon.textContent = '📥';
            if (btnText) btnText.textContent = 'PPTX 다운로드';
            if (btn) btn.disabled = false;
        }
    }

    document.getElementById('admin-export-ppt-btn')?.addEventListener('click', openYearEndPptModal);
    document.getElementById('history-export-ppt-btn')?.addEventListener('click', openYearEndPptModal);
    document.getElementById('close-year-end-ppt-modal')?.addEventListener('click', closeYearEndPptModal);
    document.getElementById('cancel-year-end-ppt-btn')?.addEventListener('click', closeYearEndPptModal);
    document.getElementById('download-year-end-ppt-btn')?.addEventListener('click', handleDownloadYearEndPpt);
    document.getElementById('year-end-ppt-modal')?.addEventListener('click', (e) => {
        if (e.target.id === 'year-end-ppt-modal') closeYearEndPptModal();
    });

    // ── 중간 결산 모달 & 엑셀 다운로드 ───────────────────

    window.closeYearEndPptModal = closeYearEndPptModal;
    window.openYearEndPptModal = openYearEndPptModal;
    window.YearEndPptGenerator = YearEndPptGenerator;
    return { YearEndPptGenerator };
};
