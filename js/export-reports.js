// ═══════════════════════════════════════════════════════════════════════
// js/export-reports.js — 엑셀 · PPT 출력 모듈 설치 진입점 (v1.7.114 분할)
//  app.js DOMContentLoaded 안의 window.__installExportReports(bridge) 호출 시점(원래 위치)에
//  아래 모듈들을 원래 순서(연간 PPT → 중간 결산 → 클럽별 정산이력 엑셀)대로 설치한다.
//  - js/excel-settlement.js          : ⛔ 정산서 셀 매핑 generateExcelFile / setCellValue (CALCULATION_LOCKED)
//  - js/excel-images.js              : xlsx 사진·영수증 삽입 embedImagesIntoXlsx
//  - js/report-yearend-ppt.js        : 연간 결산 PPT (window.__installYearEndPptReport)
//  - js/report-interim.js            : 중간 결산 모달·엑셀 (window.__installInterimReport)
//  - js/report-club-history-excel.js : 클럽별 정산이력 엑셀 (window.__installClubHistoryExcel)
// ═══════════════════════════════════════════════════════════════════════

window.__installExportReports = function (B) {
    const { YearEndPptGenerator } = window.__installYearEndPptReport(B);
    window.__installInterimReport(B, YearEndPptGenerator);
    window.__installClubHistoryExcel(B);
};
