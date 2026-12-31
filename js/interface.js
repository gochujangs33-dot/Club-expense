// 기기별 화면 설정만 변경한다. 화면 전환 시 입력 중인 폼과 Firebase 연결은 유지한다.
(() => {
    'use strict';
    const key = 'club_expense_layout';
    const root = document.documentElement;
    const switches = document.querySelectorAll('.layout-switch');
    function applyLayout(value) {
        const refined = value !== 'classic';
        root.classList.toggle('refined', refined);
        for (const button of switches) {
            button.textContent = refined ? '기존 화면' : '새 화면';
            button.title = button.textContent + '으로 전환 · 이 브라우저에 적용';
            button.hidden = false;
        }
    }
    let initial;
    try { initial = localStorage.getItem(key); } catch { /* 저장소 차단 시 현재 창에서만 적용 */ }
    applyLayout(initial);
    for (const button of switches) {
        button.addEventListener('click', () => {
            const next = root.classList.contains('refined') ? 'classic' : 'refined';
            applyLayout(next);
            try { localStorage.setItem(key, next); }
            catch (error) {
                button.title = '현재 창에만 적용되었습니다.';
                window.reportSaveFailure?.('화면 설정', error, {notify:false});
            }
        });
    }
    // 통합 관리 iframe, 지역 화면 및 같은 브라우저의 다른 탭에 반영한다.
    window.addEventListener('storage', event => {
        if (event.key === key) applyLayout(event.newValue);
    });

    for (const button of document.querySelectorAll('.work-links button')) {
        button.addEventListener('click', () => {
            const {jump, tabTarget} = button.dataset;
            const card = document.getElementById(jump);
            if (tabTarget) {
                const tab = document.getElementById(tabTarget);
                if (!tab?.getClientRects().length || tab.disabled) return;
                tab.click();
            }
            if (!card?.getClientRects().length) return;
            if (card.classList.contains('collapsed')) card.querySelector('.card-collapse-btn')?.click();
            const heading = card.querySelector('h2');
            if (heading) {
                heading.tabIndex = -1;
                heading.focus({preventScroll:true});
            }
            card.scrollIntoView({block:'start'});
        });
    }
    for (const button of document.querySelectorAll('.card-collapse-btn')) {
        const card = document.getElementById(button.dataset.card);
        if (!card) continue;
        const sync = () => {
            const open = !card.classList.contains('collapsed');
            button.setAttribute('aria-expanded', String(open));
            button.setAttribute('aria-label', card.querySelector('h2').textContent.trim() + (open ? ' 접기' : ' 펼치기'));
        };
        sync();
        new MutationObserver(sync).observe(card, {attributes:true, attributeFilter:['class']});
    }
})();
