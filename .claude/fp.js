// 리팩터링 검증용 지문(fingerprint) — 로드된 앱의 함수 코드와 구성 비교 (작업 후 삭제)
window.__fp = async function (mode) {
    const NAMES = 'APP_VERSION,APP_VERSION_DATE,AppState,DefaultRules,ExpenseCategory,MediaStoragePolicy,SettlementCalculator,SettlementValidator,_activeConfirmModalCleanup,_calcCorpForItem,_corpOverLimitApproved,_isProgrammaticCardSync,_manualPendingPerPerson,_nativeWindowAlert,_saveFailureShown,_selectedQueryYear,applyManualPerPersonToCards,autoSetTogglesAndCorp,bindResetBtn,blobToDataUrl,canvasToBlob,categoryNameMap,closeRulesGuideModal,compareHistoryEntriesNewestFirst,compressImageForStorage,compressReceiptImage,embedImagesIntoXlsx,extractValidGlobalHistory,firebaseAuth,firebaseConfig,firebaseDb,formatAmount,formatLocalDateYMD,formatMediaSize,getHistoryEntryYear,getHistoryEventPhotos,getHistoryExpenseItems,getHistoryPrizeCost,getMediaDataSize,hasFacilityFullApprovalInEntry,hasHistoryMedia,hasOverLimitApprovalInEntry,hasReceiptMedia,historyMatchesClub,isHistoryMediaExpired,loadImageFromDataUrl,openAddClubBudgetModal,openRulesGuideModal,parseAmount,readFileAsDataUrl,renderRulesGuideModalContent,reportSaveFailure,resetCorpAmount,resetSettlementSession,setCellValue,setupCurrencyInput,showAlertModal,showConfirmModal,showCorpOverLimitModal,showDiffPopup,showEditModal,showFacilityApprovalModal,showPrizeModal,stripHistoryMedia,updateCardTypeUI,updatePendingSelfPayPreview,updatePerPersonSelfPayIcon'.split(',');
    const norm = s => String(s).replace(/\s+/g, ' ').trim();
    const h = async s => {
        const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
        return [...new Uint8Array(b)].slice(0, 8).map(x => x.toString(16).padStart(2, '0')).join('');
    };
    const sig = async v => typeof v === 'function' ? 'fn:' + await h(norm(v.toString())) : typeof v;
    const out = {};
    for (const k of Object.keys(AppState).sort()) out['AppState.' + k] = await sig(AppState[k]);
    for (const n of NAMES) {
        let v;
        try { v = (0, eval)(n); } catch (e) { out['g.' + n] = 'MISSING'; continue; }
        out['g.' + n] = await sig(v);
    }
    for (const k of Object.getOwnPropertyNames(window).sort()) {
        let v; try { v = window[k]; } catch (e) { continue; }
        if (typeof v !== 'function' || k.startsWith('__install') || k === '__fp') continue;
        if (/^(pLPCommand|pRTLPCB)\d*$/.test(k)) continue; // Firebase 롱폴링 임시 콜백 (접속마다 다름)
        if (/\[native code\]/.test(Function.prototype.toString.call(v))) continue;
        out['w.' + k] = await sig(v);
    }
    // DOM 구조(첫 화면) — 화면 요소 수 비교
    out['dom.elements'] = String(document.querySelectorAll('*').length);
    out['css.rules'] = String([...document.styleSheets].reduce((n, s) => { try { return n + s.cssRules.length; } catch (e) { return n; } }, 0));
    if (mode === 'save') {
        localStorage.setItem('__fp_baseline', JSON.stringify(out));
        return { saved: Object.keys(out).length };
    }
    const base = JSON.parse(localStorage.getItem('__fp_baseline') || '{}');
    const diff = {};
    new Set([...Object.keys(base), ...Object.keys(out)]).forEach(k => {
        if (base[k] !== out[k]) diff[k] = { 기준: base[k] || '(없음)', 현재: out[k] || '(없음)' };
    });
    return { 항목수: Object.keys(out).length, 차이: diff };
};

// 샘플 정산 데이터로 정산서 엑셀을 만들어 zip 안 각 파일 내용 지문을 비교 (셀 매핑 이동 검증용)
window.__excelfp = async function (mode) {
    const keys = ['attendees', 'memberCount', 'nonMemberCount', 'expenseItems', 'clubName', 'eventPhotos', 'selfPayManuallyOverridden', 'lastCalculatedSelfPay', 'eventNote'];
    const saved = {}; keys.forEach(k => { saved[k] = AppState[k]; });
    try {
        AppState.attendees = [{ id: 1, name: '홍길동', employeeId: '1001' }, { id: 2, name: '김철수', employeeId: '1002' }, { id: 3, name: '이영희', employeeId: '1003' }];
        AppState.memberCount = 3; AppState.nonMemberCount = 0; AppState.clubName = '테스트클럽'; AppState.eventPhotos = []; AppState.eventNote = '';
        AppState.selfPayManuallyOverridden = false; AppState.lastCalculatedSelfPay = 0;
        AppState.expenseItems = [
            { id: 1, description: '식사', amount: 250000, category: 'EVENT', cardType: 'split', corporateAmount: 200000, personalAmount: 50000 },
            { id: 2, description: '대관', amount: 90000, category: 'FACILITY', cardType: 'corporate', corporateAmount: 90000, personalAmount: 0 },
            { id: 3, description: '상품 <&>', amount: 20000, category: 'PRIZE', cardType: 'corporate', corporateAmount: 20000, personalAmount: 0 }
        ];
        const file = await AppState.generateExcelFile();
        const zip = await JSZip.loadAsync(await file.arrayBuffer());
        const h = async s => {
            const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
            return [...new Uint8Array(b)].slice(0, 8).map(x => x.toString(16).padStart(2, '0')).join('');
        };
        const out = { 파일명: file.name };
        for (const name of Object.keys(zip.files).sort()) {
            if (zip.files[name].dir) continue;
            out[name] = await h(await zip.file(name).async('string'));
        }
        const sheet2 = await zip.file('xl/worksheets/sheet2.xml').async('string');
        const cell = ref => { const m = sheet2.match(new RegExp('<c r="' + ref + '"[^>]*?(?:/>|>([^]*?)</c>)')); return m ? (m[1] || '').replace(/<[^>]+>/g, '') : '(없음)'; };
        out['셀값'] = ['K4', 'K6', 'K7', 'K8', 'K9', 'K12', 'K20', 'K21', 'K24', 'K30', 'L25'].map(r => r + '=' + cell(r)).join(' | ');
        if (mode === 'save') { localStorage.setItem('__excelfp_baseline', JSON.stringify(out)); return out; }
        const base = JSON.parse(localStorage.getItem('__excelfp_baseline') || '{}');
        const diff = {};
        new Set([...Object.keys(base), ...Object.keys(out)]).forEach(k => { if (base[k] !== out[k]) diff[k] = { 기준: base[k], 현재: out[k] }; });
        return { 셀값: out['셀값'], 차이: diff };
    } finally {
        keys.forEach(k => { AppState[k] = saved[k]; });
    }
};
