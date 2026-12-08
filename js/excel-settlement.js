// ═══════════════════════════════════════════════════════════════════════
// js/excel-settlement.js — 공식 정산 양식(template.xlsx) 셀 매핑 (v1.7.113 export-reports.js에서 분리)
//  - AppState.generateExcelFile : 정산 결과를 양식 셀(K4~K30, L12~L25 등)에 채운 엑셀 파일 생성
//  - setCellValue               : 셀 XML 직접 치환 (서식 보존, 빈 셀 처리 규칙 — CALCULATION_SPEC.md §5-1)
//  기준 문서: CALCULATION_SPEC.md §5 (셀 좌표 ↔ 의미 매핑). app.js 이후(defer)에 로드된다.
//  사진·영수증 삽입(embedImagesIntoXlsx)은 js/excel-images.js 에 있다.
// ═══════════════════════════════════════════════════════════════════════

// ⛔ CALCULATION_LOCKED (엑셀 셀 매핑) ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 아래 generateExcelFile / setCellValue 의 셀 매핑과 값 계산은
// 관리자(사용자)의 명시적 서면 요청 없이는 절대 수정 금지.
// 양식 셀 좌표가 바뀐 경우에만 setCellValue 호출의 ref 를 고치고 CALCULATION_SPEC.md §5 표를 함께 갱신한다.
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 공식 정산 양식(template.xlsx)을 불러와 입력 데이터로 채운 엑셀 파일(File 객체) 생성
AppState.generateExcelFile = async function generateExcelFile() {
    const dateStr = new Date().toLocaleDateString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric' });

    const res = await fetch('./lib/template.xlsx');
    const buf = await res.arrayBuffer();
    const zip = await JSZip.loadAsync(buf);

    // 셀 값을 직접 치환하면 캐시된 수식 결과(<v>)와 calcChain이 어긋나
    // Excel에서 "복구" 경고가 뜨고 0/#DIV0! 으로 보일 수 있음.
    // calcChain.xml을 제거하고 fullCalcOnLoad를 설정해 열 때 전체 재계산되도록 함.
    zip.remove('xl/calcChain.xml');
    let workbookXml = await zip.file('xl/workbook.xml').async('string');
    if (/<calcPr[^>]*\/>/.test(workbookXml)) {
        workbookXml = workbookXml.replace(/<calcPr[^>]*\/>/, '<calcPr calcId="191029" fullCalcOnLoad="1"/>');
    } else {
        workbookXml = workbookXml.replace('</workbook>', '<calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>');
    }
    zip.file('xl/workbook.xml', workbookXml);
    const ctXmlForCalc = await zip.file('[Content_Types].xml').async('string');
    zip.file('[Content_Types].xml', ctXmlForCalc.replace(/<Override PartName="\/xl\/calcChain\.xml"[^>]*\/>/, ''));

    // 비용내역 = sheet2.xml (수식 보존을 위해 셀 XML 직접 치환)
    let sheet2 = await zip.file('xl/worksheets/sheet2.xml').async('string');

    // 엑셀 뷰어에 따라 수식의 캐시된 값(<v>)이 재계산되지 않는 경우가 있어
    // 정산 결과에 관련된 K/L열 셀들을 앱에서 계산한 값으로 직접 기입
    const calcResult = SettlementCalculator.calculate(
        this.attendees.length,
        this.expenseItems,
        this.previousPrizeTotal,
        this.rules
    );
    sheet2 = setCellValue(sheet2, 'K4', calcResult.memberCount, false);   // 참석자 수
    sheet2 = setCellValue(sheet2, 'K6', calcResult.totalCost, false);     // 총 비용 (B)
    sheet2 = setCellValue(sheet2, 'K7', calcResult.eventCost, false);     // 행사비 (C)
    sheet2 = setCellValue(sheet2, 'K8', calcResult.facilityCost, false);  // 시설 및 장비 이용료 (D)
    sheet2 = setCellValue(sheet2, 'K9', calcResult.prizeCost, false);     // 상품 (E)

    // 인당 행사비 (F)=(C)/(A) 및 정산 구간별 인당 비용/자부담 비용 (서식의 30,000/60,000/120,000원,
    // 20%/40%, 85,000원 구간 기준에 맞춰 계산 — calculateSelfPayPerPerson과 동일한 합산 결과를 가짐)
    const F = calcResult.memberCount > 0 ? calcResult.eventCost / calcResult.memberCount : 0;
    const L1 = this.rules.limit1, L2 = this.rules.limit2, L3 = this.rules.limit3,
          R2 = this.rules.rate2, R3 = this.rules.rate3, D4 = this.rules.deduction4;
    const k15 = F <= L1 ? F : 0;
    const k16 = (F > L1 && F <= L2) ? F : (F > L2 ? L2 : 0);
    const k17 = (F > L2 && F <= L3) ? (F - L2) : (F > L3 ? (L3 - L2) : 0);
    const k18 = F > L3 ? F : 0;
    const l15 = 0;
    const l16 = k16 * R2;
    const l17 = k17 * R3;
    const l18 = k18 === 0 ? 0 : (k18 - D4);
    const k20 = l15 + l16 + l17 + l18; // 인당 최소 자부담 비용
    const k21 = k20 * calcResult.memberCount; // 총 최소 자부담 비용
    const k22 = calcResult.totalCost > 0 ? k21 / calcResult.totalCost : ''; // 총 최소 자부담 비율

    if (calcResult.memberCount > 0) {
        sheet2 = setCellValue(sheet2, 'K12', F, false);
        let label12;
        if (calcResult.eventCost === 0) {
            label12 = '';
        } else if (F <= L1) {
            label12 = '전액지원';
        } else if (F <= L2) {
            label12 = `${Math.round(R2 * 100)}% 자체 부담`;
        } else if (F <= L3) {
            label12 = `'나' 구간 자부담 비용 + ${formatAmount(L2)}원 초과 금액에 대해 ${Math.round(R3 * 100)}% 자체 부담`;
        } else {
            label12 = `${formatAmount(D4)}원 이외 금액 자체 부담(최대 인당 ${(D4 / 10000).toLocaleString('ko-KR')}만원 지원)`;
        }
        sheet2 = setCellValue(sheet2, 'L12', label12, true);

        // 정산 구간표(가/나/다/라) 라벨도 현재 설정값 기준으로 갱신
        sheet2 = setCellValue(sheet2, 'J15', `가. (F) ≤ ${formatAmount(L1)}원`, true);
        sheet2 = setCellValue(sheet2, 'J16', `나. ${formatAmount(L1)}원 < (F) ≤ ${formatAmount(L2)}원`, true);
        sheet2 = setCellValue(sheet2, 'J17', `다. ${formatAmount(L2)}원 < (F) ≤ ${formatAmount(L3)}원`, true);
        sheet2 = setCellValue(sheet2, 'J18', `라. ${formatAmount(L3)}원 < (F)`, true);
    } else {
        sheet2 = setCellValue(sheet2, 'K12', '', true);
        sheet2 = setCellValue(sheet2, 'L12', '', true);
    }

    sheet2 = setCellValue(sheet2, 'K15', k15, false);
    sheet2 = setCellValue(sheet2, 'K16', k16, false);
    sheet2 = setCellValue(sheet2, 'K17', k17, false);
    sheet2 = setCellValue(sheet2, 'K18', k18, false);
    sheet2 = setCellValue(sheet2, 'L15', l15, false);
    sheet2 = setCellValue(sheet2, 'L16', l16, false);
    sheet2 = setCellValue(sheet2, 'L17', l17, false);
    sheet2 = setCellValue(sheet2, 'L18', l18, false);
    sheet2 = setCellValue(sheet2, 'K20', k20, false);
    sheet2 = setCellValue(sheet2, 'K21', k21, false);
    if (k22 === '') {
        sheet2 = setCellValue(sheet2, 'K22', '', true);
    } else {
        sheet2 = setCellValue(sheet2, 'K22', k22, false);
    }

    // D5부터 정회원 참석자 이름 입력 (최대 120명, E열 수식이 D열을 Global ID 명단과 대조)
    for (let idx = 0; idx < 120; idx++) {
        const row = 5 + idx;
        const att = this.attendees[idx];
        sheet2 = setCellValue(sheet2, `C${row}`, att ? att.employeeId : '', true);
        sheet2 = setCellValue(sheet2, `D${row}`, att ? att.name : '', true);
    }

    // 5행부터 입력 (서식상 최대 20건)
    this.expenseItems.slice(0, 20).forEach((item, idx) => {
        const row = 5 + idx;
        sheet2 = setCellValue(sheet2, `F${row}`, item.description, true);
        sheet2 = setCellValue(sheet2, `G${row}`, item.amount, false);
        sheet2 = setCellValue(sheet2, `H${row}`, categoryNameMap[item.category] || item.category, true);
    });

    // K24(실제 자부담 비용): 앱에서 계산/수정된 총 자부담 금액을 그대로 입력
    // (수정 없으면 항목별 개인카드 합계, 수정했으면 사용자가 직접 수정한 값 — v1.6.215+)
    const finalSelfPay = this.selfPayManuallyOverridden ? this.lastCalculatedSelfPay : Math.round(calcResult.itemSelfPay);
    sheet2 = setCellValue(sheet2, 'K24', finalSelfPay, false);

    // K25(실제 자부담 비율), L25(정산 결과 안내), K30(총 회사 지원금)
    if (calcResult.totalCost > 0) {
        const k25 = finalSelfPay / calcResult.totalCost;
        sheet2 = setCellValue(sheet2, 'K25', k25, false);
        const diff = finalSelfPay - k21;
        const label25 = diff >= 0
            ? `정산 문제 없음. 최소 자부담 비용보다 ${diff.toLocaleString('ko-KR')}원 추가 부담함`
            : `최소 자부담 비용 미달. ${(-diff).toLocaleString('ko-KR')}원 추가 자부담 필요.`;
        sheet2 = setCellValue(sheet2, 'L25', label25, true);
    } else {
        sheet2 = setCellValue(sheet2, 'K25', '', true);
        sheet2 = setCellValue(sheet2, 'L25', '', true);
    }
    sheet2 = setCellValue(sheet2, 'K30', calcResult.totalCost - finalSelfPay, false);

    // 상품비 사용 이력(F29 머리글, F30~ 내역, 마지막 다음 줄 누적 합계) — v1.7.162~163 사용자 요청으로 추가
    // 같은 클럽·같은 연도의 기존 정산에서 상품 항목을 날짜순으로 "M월 D일 · 상품명 / 금액" 기입.
    // 양식 기본 칸은 5줄(G30~G34). 6건 이상이면 G35, G36 … 으로 칸을 늘려 모두 기입하고,
    // 양식 L9·J10 수식의 SUM(G30:G34) 범위도 늘어난 마지막 줄까지 함께 넓힌다 (v1.7.163).
    const prizeRows = typeof collectPrizeHistoryForExcel === 'function' ? collectPrizeHistoryForExcel(this) : [];
    const PRIZE_FIRST_ROW = 30;
    const PRIZE_TEMPLATE_SLOTS = 5;
    const prizeSlots = Math.max(PRIZE_TEMPLATE_SLOTS, prizeRows.length);
    const prizeLastRow = PRIZE_FIRST_ROW + prizeSlots - 1;
    sheet2 = setCellValue(sheet2, 'F29', '날짜 · 상품명', true);
    for (let i = 0; i < prizeSlots; i++) {
        const rowNum = PRIZE_FIRST_ROW + i;
        if (i >= PRIZE_TEMPLATE_SLOTS) {
            // 양식에 없는 추가 칸: 기존 내역 칸과 같은 서식(F=24, G=25)으로 만든다
            sheet2 = ensureRowCell(sheet2, rowNum, 'F', '24');
            sheet2 = ensureRowCell(sheet2, rowNum, 'G', '25');
        }
        const line = prizeRows[i];
        sheet2 = setCellValue(sheet2, `F${rowNum}`, line ? `${formatPrizeHistoryDate(line.ymd)} · ${line.name}` : '', true);
        if (line) {
            sheet2 = setCellValue(sheet2, `G${rowNum}`, line.amount, false);
        } else {
            sheet2 = setCellValue(sheet2, `G${rowNum}`, '', true);
        }
    }
    if (prizeLastRow !== PRIZE_FIRST_ROW + PRIZE_TEMPLATE_SLOTS - 1) {
        sheet2 = sheet2.replace(/G30:G34/g, `G30:G${prizeLastRow}`);
    }
    const prizeTotalRow = prizeLastRow + 1;
    const prizeHistoryTotal = prizeRows.reduce((s, r) => s + r.amount, 0);
    sheet2 = ensureRowCell(sheet2, prizeTotalRow, 'F', '22');
    sheet2 = ensureRowCell(sheet2, prizeTotalRow, 'G', '25');
    sheet2 = setCellValue(sheet2, `F${prizeTotalRow}`, '누적 합계', true);
    sheet2 = setCellValue(sheet2, `G${prizeTotalRow}`, prizeHistoryTotal, false);

    // GridCraft 등 외부 엑셀 뷰어에서 Excel 2010 확장 조건부서식(<extLst>) 경고 팝업이 뜨지 않도록 제거
    sheet2 = sheet2.replace(/<extLst>[\s\S]*?<\/extLst>/g, '');

    zip.file('xl/worksheets/sheet2.xml', sheet2);

    // 사진 삽입 위치 구성
    // 행사사진(sheet3): B3부터 좌/우 번갈아 배치
    // 영수증(sheet4): B5부터 법인카드, D5부터 개인카드 영수증 순서대로 아래로 배치
    const placements = [];
    const PHOTO_W = 240, PHOTO_H = 180;     // 행사사진
    const RECEIPT_W = 220, RECEIPT_H = 300; // 영수증
    const RECEIPT_ROW_STEP = 16;

    const eventPhotos = this.eventPhotos || [];
    for (let pi = 0; pi < eventPhotos.length; pi++) {
        placements.push({
            sheetFile: 'sheet3.xml',
            col: 1 + pi * 5, row: 2,
            blob: await this.dataUrlToFile(eventPhotos[pi], `event${pi + 1}`),
            widthPx: PHOTO_W, heightPx: PHOTO_H
        });
    }

    let corpRow = 4, personalRow = 4;
    for (const item of this.expenseItems) {
        if (item.cardType === 'split') {
            if (item.corporateReceiptImage) {
                placements.push({ sheetFile: 'sheet4.xml', col: 1, row: corpRow, blob: await this.dataUrlToFile(item.corporateReceiptImage, 'corp'), widthPx: RECEIPT_W, heightPx: RECEIPT_H });
                corpRow += RECEIPT_ROW_STEP;
            }
            if (item.personalReceiptImage) {
                placements.push({ sheetFile: 'sheet4.xml', col: 3, row: personalRow, blob: await this.dataUrlToFile(item.personalReceiptImage, 'personal'), widthPx: RECEIPT_W, heightPx: RECEIPT_H });
                personalRow += RECEIPT_ROW_STEP;
            }
        } else if (item.receiptImage) {
            if (item.cardType === 'personal') {
                placements.push({ sheetFile: 'sheet4.xml', col: 3, row: personalRow, blob: await this.dataUrlToFile(item.receiptImage, 'personal'), widthPx: RECEIPT_W, heightPx: RECEIPT_H });
                personalRow += RECEIPT_ROW_STEP;
            } else {
                // 법인카드(기본값)
                placements.push({ sheetFile: 'sheet4.xml', col: 1, row: corpRow, blob: await this.dataUrlToFile(item.receiptImage, 'corp'), widthPx: RECEIPT_W, heightPx: RECEIPT_H });
                corpRow += RECEIPT_ROW_STEP;
            }
        }
    }

    if (placements.length > 0) {
        await embedImagesIntoXlsx(zip, placements);
    }

    const wbout = await zip.generateAsync({ type: 'arraybuffer' });
    const settleDateInput = document.getElementById('settlement-date-input');
    const settleDateVal = settleDateInput ? settleDateInput.value : '';
    const fileDateStr = (settleDateVal || formatLocalDateYMD()).replace(/-/g, '');
    const safeClubName = (this.clubName || '클럽').replace(/[\\/:*?"<>|]/g, '_');
    const fileName = `${safeClubName}(${fileDateStr}).xlsx`;
    return new File([wbout], fileName, { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
};

// 셀 XML을 직접 치환 (기존 서식/스타일(s 속성) 보존, 수식(_xlfn 등) 손상 방지)
function setCellValue(xml, ref, value, isString) {
    const escaped = String(value).replace(/[<>&'"]/g, c => ({
        '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;'
    }[c]));

    // 빈 문자열은 inlineStr("")로 채우면 COUNTA가 비어있지 않은 셀로 카운트하므로
    // 진짜 빈 셀(자체 닫힘 <c r="REF" s="N"/>)로 만들어 COUNTA에서 제외되도록 함
    const isEmptyString = isString && String(value) === '';

    // 자체 닫힘 빈 셀: <c r="REF" s="N"/>
    const reSelf = new RegExp(`<c r="${ref}"([^>]*?)/>`);
    const mSelf = xml.match(reSelf);
    if (mSelf) {
        const attrs = mSelf[1].replace(/\st="[^"]*"/, '');
        if (isEmptyString) {
            return xml.replace(reSelf, `<c r="${ref}"${attrs}/>`);
        }
        const replacement = isString
            ? `<c r="${ref}"${attrs} t="inlineStr"><is><t xml:space="preserve">${escaped}</t></is></c>`
            : `<c r="${ref}"${attrs}><v>${value}</v></c>`;
        return xml.replace(reSelf, replacement);
    }

    // 내용이 있는 셀(수식 등): <c r="REF" ...>...</c> — 수식을 제거하고 값으로 치환
    const reFull = new RegExp(`<c r="${ref}"([^>]*?)>[\\s\\S]*?</c>`);
    const mFull = xml.match(reFull);
    if (mFull) {
        const attrs = mFull[1].replace(/\st="[^"]*"/, '');
        if (isEmptyString) {
            return xml.replace(reFull, `<c r="${ref}"${attrs}/>`);
        }
        const replacement = isString
            ? `<c r="${ref}"${attrs} t="inlineStr"><is><t xml:space="preserve">${escaped}</t></is></c>`
            : `<c r="${ref}"${attrs}><v>${value}</v></c>`;
        return xml.replace(reFull, replacement);
    }

    return xml;
}
// ⛔ CALCULATION_LOCKED END ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

// 'YYYY-MM-DD' → 'M월 D일' (상품비 사용 이력 표기용, v1.7.162)
function formatPrizeHistoryDate(ymd) {
    const m = String(ymd || '').match(/^\d{4}-(\d{2})-(\d{2})/);
    return m ? `${Number(m[1])}월 ${Number(m[2])}일` : '날짜 미상';
}

// 양식에 없는 셀을 열 순서에 맞춰 빈 셀로 추가 (행이 없으면 행 순서에 맞춰 새로 만든다) — setCellValue 가 채울 수 있게 한다 (v1.7.162~163)
function ensureRowCell(xml, rowNum, col, styleId) {
    const ref = `${col}${rowNum}`;
    if (new RegExp(`<c r="${ref}"[\\s>/]`).test(xml)) return xml;
    const colNum = c => c.split('').reduce((n, ch) => n * 26 + (ch.charCodeAt(0) - 64), 0);
    const newCell = `<c r="${ref}" s="${styleId}"/>`;
    const reRow = new RegExp(`(<row r="${rowNum}"[^>]*>)([\\s\\S]*?)(</row>)`);
    const m = xml.match(reRow);
    if (!m) {
        // 행 자체가 없으면 r 값이 더 큰 첫 행 앞(없으면 </sheetData> 앞)에 새 행 추가
        const newRow = `<row r="${rowNum}">${newCell}</row>`;
        const later = [...xml.matchAll(/<row r="(\d+)"/g)].find(x => Number(x[1]) > rowNum);
        if (later) return xml.slice(0, later.index) + newRow + xml.slice(later.index);
        return xml.replace('</sheetData>', `${newRow}</sheetData>`);
    }
    // 열 번호가 더 큰 첫 셀 앞에 끼워 넣는다
    const body = m[2];
    const cellRe = /<c r="([A-Z]+)\d+"/g;
    let insertAt = body.length, cm;
    while ((cm = cellRe.exec(body))) {
        if (colNum(cm[1]) > colNum(col)) { insertAt = cm.index; break; }
    }
    const nextBody = body.slice(0, insertAt) + newCell + body.slice(insertAt);
    return xml.replace(reRow, `$1${nextBody.replace(/\$/g, '$$$$')}$3`);
}
