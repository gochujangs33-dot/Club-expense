// ═══════════════════════════════════════════════════════════════════════
// js/report-club-history-excel.js — 클럽별 정산이력 엑셀 (v1.7.114 export-reports.js에서 분리)
//  - downloadClubHistoryByDateExcel (일자별 취합) / downloadAllClubsHistoryBySheetExcel (클럽별 시트 총정리)
// ═══════════════════════════════════════════════════════════════════════

window.__installClubHistoryExcel = function (B) {
    // ── 관리자 클럽별 정산이력 일자별 취합 엑셀 다운로드 (v1.7.97) ──
    function buildClubHistoryByDateRows(entries) {
        const sorted = (entries || []).slice().sort((a, b) => {
            const dA = (a && a.settlementDate) ? String(a.settlementDate).slice(0, 10) : formatLocalDateYMD(new Date((a && (a.date || a.id)) || 0));
            const dB = (b && b.settlementDate) ? String(b.settlementDate).slice(0, 10) : formatLocalDateYMD(new Date((b && (b.date || b.id)) || 0));
            if (dA !== dB) return dA.localeCompare(dB);
            const cA = String((a && a.clubName) || '');
            const cB = String((b && b.clubName) || '');
            if (cA !== cB) return cA.localeCompare(cB, 'ko-KR');
            return (Number(a && a.id) || 0) - (Number(b && b.id) || 0);
        });

        const getCatCost = (entry, cat, legacy) => {
            const items = Array.isArray(entry?.expenseItems) ? entry.expenseItems : [];
            if (items.length > 0) {
                return items.filter(i => i && i.category === cat).reduce((s, i) => s + Math.max(0, parseAmount(i.amount)), 0);
            }
            return Math.max(0, parseAmount(entry?.[legacy]));
        };

        return sorted.map((entry, idx) => {
            const dateStr = (entry.settlementDate && /^\d{4}-\d{2}-\d{2}/.test(entry.settlementDate))
                ? entry.settlementDate.slice(0, 10)
                : formatLocalDateYMD(new Date(entry.date || entry.id || Date.now()));
            const eventCost = getCatCost(entry, ExpenseCategory.EVENT, 'eventCost');
            const facilityCost = getCatCost(entry, ExpenseCategory.FACILITY, 'facilityCost');
            const prizeCost = getCatCost(entry, ExpenseCategory.PRIZE, 'prizeCost');
            const totalCost = Object.prototype.hasOwnProperty.call(entry, 'totalCost')
                ? Math.max(0, parseAmount(entry.totalCost))
                : (eventCost + facilityCost + prizeCost);
            const selfPay = Math.max(0, parseAmount(entry.totalSelfPay));
            const support = Object.prototype.hasOwnProperty.call(entry, 'finalSupportAmount')
                ? Math.max(0, parseAmount(entry.finalSupportAmount))
                : Math.max(0, totalCost - selfPay);
            const memberCount = Number.isFinite(Number(entry.memberCount))
                ? Number(entry.memberCount)
                : (Array.isArray(entry.attendees) ? entry.attendees.length : 0);
            const nonMemberCount = Math.max(0, parseInt(entry.nonMemberCount, 10) || 0);
            const itemsText = (Array.isArray(entry.expenseItems) ? entry.expenseItems : [])
                .map(it => `${it.description || '항목'}(${formatAmount(it.amount || 0)}원)`)
                .join(', ');
            const attendeesText = (Array.isArray(entry.attendees) ? entry.attendees : [])
                .map(a => a && a.employeeId ? `${a.name}(${a.employeeId})` : (a?.name || ''))
                .filter(Boolean)
                .join(', ');

            return {
                seq: idx + 1,
                clubName: entry.clubName || '기본 클럽',
                date: dateStr || '-',
                creatorName: entry.creatorName || '-',
                memberCount,
                nonMemberCount,
                eventCost,
                facilityCost,
                prizeCost,
                support,
                selfPay,
                totalCost,
                itemsText,
                attendeesText,
                eventNote: String(entry.eventNote || '').trim()
            };
        });
    }
    window.buildClubHistoryByDateRows = buildClubHistoryByDateRows;

    function calcExcelDisplayWidth(val, isNumber = false) {
        if (val === null || val === undefined || val === '') return 0;
        const text = (isNumber && typeof val === 'number' && Number.isFinite(val))
            ? Math.round(val).toLocaleString('ko-KR')
            : String(val);
        const lines = text.split(/\r?\n/);
        let maxW = 0;
        for (const line of lines) {
            let w = 0;
            for (let i = 0; i < line.length; i++) {
                const code = line.charCodeAt(i);
                const isWide = (
                    (code >= 0x1100 && code <= 0x11FF) ||
                    (code >= 0x3000 && code <= 0x9FFF) ||
                    (code >= 0xAC00 && code <= 0xD7AF) ||
                    (code >= 0xF900 && code <= 0xFAFF) ||
                    (code >= 0xFF01 && code <= 0xFF60) ||
                    (code >= 0xFFE0 && code <= 0xFFE6)
                );
                w += isWide ? 2.05 : 1.05;
            }
            if (w > maxW) maxW = w;
        }
        return maxW;
    }

    function buildClubHistoryByDateSheetMeta(aoa, headers, rowsCount) {
        const colBounds = [
            { min: 7, max: 10 },   // 0: 순번
            { min: 14, max: 28 },  // 1: 클럽명
            { min: 13, max: 16 },  // 2: 행사 날짜
            { min: 10, max: 16 },  // 3: 정산인
            { min: 14, max: 20 },  // 4: 참석 인원(명)
            { min: 12, max: 18 },  // 5: 비회원(명)
            { min: 14, max: 22 },  // 6: 행사비(원)
            { min: 15, max: 22 },  // 7: 시설·장비(원)
            { min: 14, max: 22 },  // 8: 상품비(원)
            { min: 16, max: 22 },  // 9: 회사 지원금(원)
            { min: 16, max: 22 },  // 10: 자부담 비용(원)
            { min: 14, max: 22 },  // 11: 총 비용(원)
            { min: 26, max: 52 },  // 12: 세부 비용 내역
            { min: 30, max: 56 },  // 13: 참석자 명단
            { min: 14, max: 36 }   // 14: 비고
        ];
        const numColSet = new Set([4, 5, 6, 7, 8, 9, 10, 11]);
        const cols = headers.map((h, cIdx) => {
            let maxW = calcExcelDisplayWidth(h, false) + 4;
            for (let rIdx = 3; rIdx < aoa.length; rIdx++) {
                const cellVal = aoa[rIdx] ? aoa[rIdx][cIdx] : '';
                const w = calcExcelDisplayWidth(cellVal, numColSet.has(cIdx)) + 3;
                if (w > maxW) maxW = w;
            }
            const bound = colBounds[cIdx] || { min: 10, max: 40 };
            const clamped = Math.ceil(Math.max(bound.min, Math.min(bound.max, maxW)));
            return { wch: clamped };
        });

        const rowMeta = [
            { hpt: 28 },
            { hpt: 8 },
            { hpt: 25 }
        ];
        for (let i = 0; i < rowsCount; i++) {
            rowMeta.push({ hpt: 25 });
        }
        rowMeta.push({ hpt: 25 });
        return { cols, rowMeta };
    }
    window.buildClubHistoryByDateSheetMeta = buildClubHistoryByDateSheetMeta;

    const CLUB_HISTORY_HEADERS = ['순번', '클럽명', '행사 날짜', '정산인', '참석 인원(명)', '비회원(명)', '행사비(원)', '시설·장비(원)', '상품비(원)', '회사 지원금(원)', '자부담 비용(원)', '총 비용(원)', '세부 비용 내역', '참석자 명단', '비고'];
    const CLUB_HISTORY_STYLES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <numFmts count="1">
    <numFmt numFmtId="164" formatCode="#,##0"/>
  </numFmts>
  <fonts count="8">
    <font><sz val="10"/><color rgb="FF0F172A"/><name val="맑은 고딕"/></font>
    <font><b/><sz val="13"/><color rgb="FFFFFFFF"/><name val="맑은 고딕"/></font>
    <font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="맑은 고딕"/></font>
    <font><b/><sz val="10"/><color rgb="FF0F172A"/><name val="맑은 고딕"/></font>
    <font><b/><sz val="10"/><color rgb="FF047857"/><name val="맑은 고딕"/></font>
    <font><b/><sz val="10"/><color rgb="FFDC2626"/><name val="맑은 고딕"/></font>
    <font><b/><sz val="10"/><color rgb="FF1E40AF"/><name val="맑은 고딕"/></font>
    <font><sz val="10"/><color rgb="FF334155"/><name val="맑은 고딕"/></font>
  </fonts>
  <fills count="10">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF1E3A8A"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF334155"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF8FAFC"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFECFDF5"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFD1FAE5"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFEF2F2"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFEE2E2"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFE2E8F0"/></patternFill></fill>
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
      <bottom style="medium"><color rgb="FF475569"/></bottom>
      <diagonal/>
    </border>
  </borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="24">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>
    <xf numFmtId="0" fontId="2" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="2" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="7" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="7" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="3" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>
    <xf numFmtId="0" fontId="3" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>
    <xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="164" fontId="0" fillId="4" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="164" fontId="4" fillId="5" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="164" fontId="4" fillId="6" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="164" fontId="5" fillId="7" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="164" fontId="5" fillId="8" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="164" fontId="6" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="164" fontId="6" fillId="4" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="0" fontId="7" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>
    <xf numFmtId="0" fontId="7" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>
    <xf numFmtId="0" fontId="3" fillId="9" borderId="2" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="164" fontId="3" fillId="9" borderId="2" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="164" fontId="4" fillId="9" borderId="2" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="164" fontId="5" fillId="9" borderId="2" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="164" fontId="6" fillId="9" borderId="2" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="0" fontId="3" fillId="9" borderId="2" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>
  </cellXfs>
  <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

    function makeUniqueSheetName(rawName, usedNames) {
        const cleaned = String(rawName || '시트').replace(/[\\/?*[\]:]/g, '_').trim() || '시트';
        let base = cleaned.slice(0, 31);
        if (!usedNames.has(base)) {
            usedNames.add(base);
            return base;
        }
        let n = 2;
        while (true) {
            const suffix = `_${n}`;
            const candidate = cleaned.slice(0, 31 - suffix.length) + suffix;
            if (!usedNames.has(candidate)) {
                usedNames.add(candidate);
                return candidate;
            }
            n++;
        }
    }

    function appendClubHistoryDateSheet(wb, { clubName, rows, yearLabel, sheetName }) {
        const headers = CLUB_HISTORY_HEADERS;
        const title = `${clubName} 일자별 정산이력 취합 (${yearLabel} · 총 ${rows.length}건)`;
        const aoa = [
            [title],
            [],
            headers,
            ...rows.map(r => [
                r.seq,
                r.clubName,
                r.date,
                r.creatorName,
                r.memberCount,
                r.nonMemberCount,
                r.eventCost,
                r.facilityCost,
                r.prizeCost,
                r.support,
                r.selfPay,
                r.totalCost,
                r.itemsText,
                r.attendeesText,
                r.eventNote
            ])
        ];

        const totals = rows.reduce((acc, r) => ({
            memberCount: acc.memberCount + r.memberCount,
            nonMemberCount: acc.nonMemberCount + r.nonMemberCount,
            eventCost: acc.eventCost + r.eventCost,
            facilityCost: acc.facilityCost + r.facilityCost,
            prizeCost: acc.prizeCost + r.prizeCost,
            support: acc.support + r.support,
            selfPay: acc.selfPay + r.selfPay,
            totalCost: acc.totalCost + r.totalCost
        }), { memberCount: 0, nonMemberCount: 0, eventCost: 0, facilityCost: 0, prizeCost: 0, support: 0, selfPay: 0, totalCost: 0 });

        aoa.push([
            '합계', '', `${rows.length}건`, '',
            totals.memberCount, totals.nonMemberCount,
            totals.eventCost, totals.facilityCost, totals.prizeCost,
            totals.support, totals.selfPay, totals.totalCost,
            '', '', ''
        ]);

        const ws = XLSX.utils.aoa_to_sheet(aoa);
        const { cols, rowMeta } = buildClubHistoryByDateSheetMeta(aoa, headers, rows.length);
        ws['!cols'] = cols;
        ws['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: headers.length - 1 } }];
        ws['!rows'] = rowMeta;

        const numCols = [4, 5, 6, 7, 8, 9, 10, 11];
        for (let rIdx = 3; rIdx < 3 + rows.length + 1; rIdx++) {
            numCols.forEach(cIdx => {
                const cellRef = XLSX.utils.encode_cell({ r: rIdx, c: cIdx });
                if (ws[cellRef] && typeof ws[cellRef].v === 'number') {
                    ws[cellRef].z = '#,##0';
                }
            });
        }

        XLSX.utils.book_append_sheet(wb, ws, sheetName);

        const colLetters = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'N', 'O'];
        const styleMap = new Map();
        colLetters.forEach(c => styleMap.set(`${c}1`, 1));
        colLetters.forEach((c, idx) => styleMap.set(`${c}3`, (idx >= 12 && idx <= 13) ? 3 : 2));

        rows.forEach((_, idx) => {
            const rowNum = 4 + idx;
            const zebra = idx % 2 === 1;
            colLetters.forEach((c, cIdx) => {
                let s;
                if (cIdx === 0 || cIdx === 2 || cIdx === 3) s = zebra ? 5 : 4;
                else if (cIdx === 1) s = zebra ? 7 : 6;
                else if (cIdx === 9) s = zebra ? 11 : 10;
                else if (cIdx === 10) s = zebra ? 13 : 12;
                else if (cIdx === 11) s = zebra ? 15 : 14;
                else if (cIdx >= 12) s = zebra ? 17 : 16;
                else s = zebra ? 9 : 8;
                styleMap.set(`${c}${rowNum}`, s);
            });
        });

        const totalRowNum = 4 + rows.length;
        colLetters.forEach((c, cIdx) => {
            let s;
            if (cIdx <= 3) s = 18;
            else if (cIdx === 9) s = 20;
            else if (cIdx === 10) s = 21;
            else if (cIdx === 11) s = 22;
            else if (cIdx >= 12) s = 23;
            else s = 19;
            styleMap.set(`${c}${totalRowNum}`, s);
        });

        return { styleMap, totals };
    }

    async function downloadStyledClubHistoryWorkbook(wb, sheetStyleMaps, fileName) {
        if (typeof JSZip === 'undefined') {
            XLSX.writeFile(wb, fileName);
            return;
        }
        try {
            const rawBytes = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
            const zip = await JSZip.loadAsync(rawBytes);
            zip.file('xl/styles.xml', CLUB_HISTORY_STYLES_XML);

            for (let i = 0; i < sheetStyleMaps.length; i++) {
                const sheetPath = `xl/worksheets/sheet${i + 1}.xml`;
                const fileObj = zip.file(sheetPath);
                if (!fileObj) continue;
                const styleMap = sheetStyleMaps[i];
                let sheetXml = await fileObj.async('string');
                sheetXml = sheetXml.replace(/<c r="([A-Z]+\d+)"([^>]*)>/g, (full, ref, attrs) => {
                    const sIdx = styleMap.get(ref);
                    if (sIdx === undefined) return full;
                    const cleanAttrs = attrs.replace(/\s*s="\d+"/, '');
                    return `<c r="${ref}" s="${sIdx}"${cleanAttrs}>`;
                });
                zip.file(sheetPath, sheetXml);
            }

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
            console.warn('일자별 취합 스타일 적용 엑셀 생성 실패, 기본 다운로드로 폴백:', err);
            XLSX.writeFile(wb, fileName);
        }
    }

    async function downloadClubHistoryByDateExcel({ clubName = '전체 클럽', entries = [], yearLabel = '전체' } = {}) {
        if (typeof XLSX === 'undefined') {
            alert('엑셀 라이브러리가 준비되지 않았습니다.');
            return;
        }
        const rows = buildClubHistoryByDateRows(entries);
        if (rows.length === 0) {
            if (typeof showAlertModal === 'function') {
                showAlertModal(`'${clubName}' (${yearLabel})에 다운로드할 정산 이력이 없습니다.`, '정산 이력 없음', 'ℹ️');
            } else {
                alert(`'${clubName}' (${yearLabel})에 다운로드할 정산 이력이 없습니다.`);
            }
            return;
        }

        const wb = XLSX.utils.book_new();
        const usedNames = new Set();
        const sheetName = makeUniqueSheetName(String(clubName || '정산이력').slice(0, 28), usedNames);
        const { styleMap } = appendClubHistoryDateSheet(wb, { clubName, rows, yearLabel, sheetName });

        const safeFileClub = String(clubName || '전체클럽').replace(/[\\/:*?"<>|]/g, '_');
        const safeFileYear = String(yearLabel || '전체').replace(/[\\/:*?"<>|]/g, '_');
        const fileName = `${safeFileClub}_일자별_정산이력_${safeFileYear}.xlsx`;
        await downloadStyledClubHistoryWorkbook(wb, [styleMap], fileName);
    }
    window.downloadClubHistoryByDateExcel = downloadClubHistoryByDateExcel;

    // 실참석(중복 제외) 인원: 사번 우선, 사번 없으면 이름 기준 (연간 결산 PPT의 실인원과 같은 기준)
    function countUniqueAttendeesForSummary(entryList) {
        const seen = new Set();
        (entryList || []).forEach(entry => {
            if (!entry) return;
            (entry.attendees || []).forEach(a => {
                if (!a) return;
                const key = a.employeeId ? `id:${a.employeeId}` : (a.name ? `name:${a.name}` : null);
                if (key) seen.add(key);
            });
        });
        return seen.size;
    }

    async function downloadAllClubsHistoryBySheetExcel({ entries = [], yearLabel = '전체' } = {}) {
        if (typeof XLSX === 'undefined') {
            alert('엑셀 라이브러리가 준비되지 않았습니다.');
            return;
        }
        const allRows = buildClubHistoryByDateRows(entries);
        if (allRows.length === 0) {
            if (typeof showAlertModal === 'function') {
                showAlertModal(`(${yearLabel})에 다운로드할 전체 정산 이력이 없습니다.`, '정산 이력 없음', 'ℹ️');
            } else {
                alert(`(${yearLabel})에 다운로드할 전체 정산 이력이 없습니다.`);
            }
            return;
        }

        const clubMap = new Map();
        (entries || []).forEach(entry => {
            if (!entry) return;
            const cName = entry.clubName || '기본 클럽';
            if (!clubMap.has(cName)) clubMap.set(cName, []);
            clubMap.get(cName).push(entry);
        });
        const sortedClubNames = Array.from(clubMap.keys()).sort((a, b) => a.localeCompare(b, 'ko-KR'));

        const wb = XLSX.utils.book_new();
        const usedNames = new Set(['전체 요약']);
        const clubSheetsData = sortedClubNames.map((cName, idx) => {
            const cRows = buildClubHistoryByDateRows(clubMap.get(cName));
            const sheetName = makeUniqueSheetName(cName, usedNames);
            const totals = cRows.reduce((acc, r) => ({
                count: acc.count + 1,
                memberCount: acc.memberCount + r.memberCount,
                nonMemberCount: acc.nonMemberCount + r.nonMemberCount,
                eventCost: acc.eventCost + r.eventCost,
                facilityCost: acc.facilityCost + r.facilityCost,
                prizeCost: acc.prizeCost + r.prizeCost,
                support: acc.support + r.support,
                selfPay: acc.selfPay + r.selfPay,
                totalCost: acc.totalCost + r.totalCost
            }), { count: 0, memberCount: 0, nonMemberCount: 0, eventCost: 0, facilityCost: 0, prizeCost: 0, support: 0, selfPay: 0, totalCost: 0 });
            const uniqueCount = countUniqueAttendeesForSummary(clubMap.get(cName));
            return { seq: idx + 1, clubName: cName, sheetName, rows: cRows, totals, uniqueCount };
        });

        // Sheet 1: 전체 클럽 요약 시트
        const sumHeaders = ['순번', '클럽명', '정산 건수', '참석 인원(명)', '실참석(중복 제외, 명)', '비회원(명)', '행사비(원)', '시설·장비(원)', '상품비(원)', '회사 지원금(원)', '자부담 비용(원)', '총 비용(원)'];
        const sumTitle = `전체 클럽 정산이력 총정리 요약 (${yearLabel} · ${clubSheetsData.length}개 클럽 · 총 ${allRows.length}건)`;
        const grandTotals = clubSheetsData.reduce((acc, c) => ({
            count: acc.count + c.totals.count,
            memberCount: acc.memberCount + c.totals.memberCount,
            nonMemberCount: acc.nonMemberCount + c.totals.nonMemberCount,
            eventCost: acc.eventCost + c.totals.eventCost,
            facilityCost: acc.facilityCost + c.totals.facilityCost,
            prizeCost: acc.prizeCost + c.totals.prizeCost,
            support: acc.support + c.totals.support,
            selfPay: acc.selfPay + c.totals.selfPay,
            totalCost: acc.totalCost + c.totals.totalCost
        }), { count: 0, memberCount: 0, nonMemberCount: 0, eventCost: 0, facilityCost: 0, prizeCost: 0, support: 0, selfPay: 0, totalCost: 0 });

        const sumAoa = [
            [sumTitle],
            [],
            sumHeaders,
            ...clubSheetsData.map(c => [
                c.seq,
                c.clubName,
                c.totals.count,
                c.totals.memberCount,
                c.uniqueCount,
                c.totals.nonMemberCount,
                c.totals.eventCost,
                c.totals.facilityCost,
                c.totals.prizeCost,
                c.totals.support,
                c.totals.selfPay,
                c.totals.totalCost
            ]),
            [
                '합계', `${clubSheetsData.length}개 클럽`,
                grandTotals.count, grandTotals.memberCount, countUniqueAttendeesForSummary(entries), grandTotals.nonMemberCount,
                grandTotals.eventCost, grandTotals.facilityCost, grandTotals.prizeCost,
                grandTotals.support, grandTotals.selfPay, grandTotals.totalCost
            ]
        ];

        const sumWs = XLSX.utils.aoa_to_sheet(sumAoa);
        sumWs['!cols'] = sumHeaders.map((h, cIdx) => {
            let maxW = calcExcelDisplayWidth(h, false) + 4;
            for (let rIdx = 3; rIdx < sumAoa.length; rIdx++) {
                const w = calcExcelDisplayWidth(sumAoa[rIdx][cIdx], cIdx >= 2) + 3;
                if (w > maxW) maxW = w;
            }
            const minW = cIdx === 0 ? 7 : (cIdx === 1 ? 18 : 13);
            return { wch: Math.ceil(Math.max(minW, Math.min(30, maxW))) };
        });
        sumWs['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: sumHeaders.length - 1 } }];
        sumWs['!rows'] = [
            { hpt: 28 },
            { hpt: 8 },
            { hpt: 25 },
            ...clubSheetsData.map(() => ({ hpt: 25 })),
            { hpt: 25 }
        ];
        for (let rIdx = 3; rIdx < 3 + clubSheetsData.length + 1; rIdx++) {
            for (let cIdx = 2; cIdx <= 11; cIdx++) {
                const cellRef = XLSX.utils.encode_cell({ r: rIdx, c: cIdx });
                if (sumWs[cellRef] && typeof sumWs[cellRef].v === 'number') {
                    sumWs[cellRef].z = '#,##0';
                }
            }
        }
        XLSX.utils.book_append_sheet(wb, sumWs, '전체 요약');

        const sumColLetters = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L'];
        const sumStyleMap = new Map();
        sumColLetters.forEach(c => sumStyleMap.set(`${c}1`, 1));
        sumColLetters.forEach(c => sumStyleMap.set(`${c}3`, 2));
        clubSheetsData.forEach((_, idx) => {
            const rowNum = 4 + idx;
            const zebra = idx % 2 === 1;
            sumColLetters.forEach((c, cIdx) => {
                let s;
                if (cIdx === 0) s = zebra ? 5 : 4;
                else if (cIdx === 1) s = zebra ? 7 : 6;
                else if (cIdx === 9) s = zebra ? 11 : 10;
                else if (cIdx === 10) s = zebra ? 13 : 12;
                else if (cIdx === 11) s = zebra ? 15 : 14;
                else s = zebra ? 9 : 8;
                sumStyleMap.set(`${c}${rowNum}`, s);
            });
        });
        const sumTotalRowNum = 4 + clubSheetsData.length;
        sumColLetters.forEach((c, cIdx) => {
            let s;
            if (cIdx <= 1) s = 18;
            else if (cIdx === 9) s = 20;
            else if (cIdx === 10) s = 21;
            else if (cIdx === 11) s = 22;
            else s = 19;
            sumStyleMap.set(`${c}${sumTotalRowNum}`, s);
        });

        const sheetStyleMaps = [sumStyleMap];
        clubSheetsData.forEach(c => {
            const { styleMap } = appendClubHistoryDateSheet(wb, {
                clubName: c.clubName,
                rows: c.rows,
                yearLabel,
                sheetName: c.sheetName
            });
            sheetStyleMaps.push(styleMap);
        });

        const safeFileYear = String(yearLabel || '전체').replace(/[\\/:*?"<>|]/g, '_');
        const fileName = `전체클럽_시트별_정산이력_총정리_${safeFileYear}.xlsx`;
        await downloadStyledClubHistoryWorkbook(wb, sheetStyleMaps, fileName);
    }
    window.downloadAllClubsHistoryBySheetExcel = downloadAllClubsHistoryBySheetExcel;
};
