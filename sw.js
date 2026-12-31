/**
 * Service Worker — 클럽 비용 정산기
 *
 * ★ 업데이트 방법:
 *   코드를 수정한 후 아래 APP_VERSION 숫자만 올려주세요.
 *   예) '1.0.0' → '1.1.0'
 *   그러면 앱에 자동으로 "업데이트 있음" 알림이 표시됩니다.
 */
const APP_VERSION = '1.7.221';
const CACHE_NAME = `club-expense-v${APP_VERSION}`;

const ASSETS = [
  './',
  './index.html',
  './css/01-toggles-audit-log.css',
  './css/02-base-layout.css',
  './css/03-settings-directory-tables.css',
  './css/04-settlement.css',
  './css/05-login-admin-charts.css',
  './css/06-light-theme.css',
  './css/07-selfpay-splitter.css',
  './css/08-modals-popups.css',
  './css/09-mobile-wide-extras.css',
  './css/10-interface.css',
  './js/interface.js',
  './js/calc-locked.js',
  './js/club-year-ledger.js',
  './js/settlement-history.js',
  './js/ui-modals.js',
  './js/changelog-data.js',
  './js/init-core.js',
  './js/init-settings.js',
  './js/init-settlement-actions.js',
  './js/init-attendees.js',
  './js/init-expense-form.js',
  './js/init-club-extras.js',
  './js/init-club-form.js',
  './js/init-photo-feedback.js',
  './js/init-admin-rest.js',
  './js/region-release.js',
  './js/regions.js',
  './js/region-archive.js',
  './app.js',
  './js/state-audit.js',
  './js/state-storage.js',
  './js/state-clubs.js',
  './js/state-entry.js',
  './js/state-render.js',
  './js/directory.js',
  './js/regular-members.js',
  './js/email-report.js',
  './js/charts.js',
  './js/excel-settlement.js',
  './js/excel-images.js',
  './js/report-yearend-ppt.js',
  './js/report-interim.js',
  './js/report-club-history-excel.js',
  './js/export-reports.js',
  './js/admin-clubs.js',
  './js/admin-dashboard.js',
  './js/admin-users-audit.js',
  './js/auth-firebase.js',
  './js/legacy-cleanup.js',
  './js/new-auth.js',
  './js/rules-manager.js',
  './js/selfpay-splitter.js',
  './national/analysis.js',
  './national/insights.js',
  './national/clubs.js',
  './national/comparison.js',
  './national/comparison.css',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './lib/xlsx.mini.min.js',
  './lib/jszip.min.js',
  './lib/pptxgen.min.js',
  './lib/chart.min.js',
  './lib/template.xlsx',
  './lib/i18n.js',
  './assets/login-bg.jpg'
];

// ── 설치: 필요한 파일을 캐시에 저장 ──────────────────────────────
// skipWaiting()을 설치 시 즉시 호출 — 새 버전 배포 시 대기 없이 바로 활성화
self.addEventListener('install', event => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME)
      // cache: 'reload' — 브라우저 HTTP 캐시(GitHub Pages max-age 600초)를 우회하고
      // 항상 서버에서 최신 파일을 받아 캐시 (구버전 app.js가 새 캐시에 들어가는 것 방지)
      .then(cache => cache.addAll(ASSETS.map(u => new Request(u, { cache: 'reload' }))))
  );
});

// ── 활성화: 이전 버전 캐시 삭제 ───────────────────────────────────
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(
        keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))
      )
    ).then(() => self.clients.claim())
      .then(() => {
        // claim() 완료 후 모든 탭에 새 버전 알림
        return self.clients.matchAll({ type: 'window' }).then(clients => {
          clients.forEach(client =>
            client.postMessage({ type: 'SW_UPDATED', version: APP_VERSION })
          );
        });
      })
  );
});

// ── 요청 처리: 네트워크 우선, 실패 시 캐시 ────────────────────────
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;

  // 앱 화면을 구성하는 HTML·JS·CSS는 GitHub Pages의 HTTP 캐시를 거치지 않는다.
  // 이전 앱 셸이 최신 SW를 감지한 뒤에도 과거 index.html/app.js를 다시 받는 문제를 방지한다.
  const requestUrl = new URL(event.request.url);
  const isSameOrigin = requestUrl.origin === self.location.origin;
  if (!isSameOrigin || requestUrl.pathname.startsWith('/national/')) return;
  const isAppShell = isSameOrigin && (
    event.request.mode === 'navigate' ||
    /\.(?:html|js|css)$/.test(requestUrl.pathname)
  );
  const networkRequest = isAppShell
    ? new Request(event.request, { cache: 'reload' })
    : event.request;

  event.respondWith(
    fetch(networkRequest)
      .then(response => {
        // 성공하면 캐시도 최신으로 갱신
        const clone = response.clone();
        caches.open(CACHE_NAME).then(cache => cache.put(event.request, clone));
        return response;
      })
      .catch(() => caches.match(event.request))
  );
});

// ── 페이지에서 skipWaiting / 버전 질의 요청 수신 ─────────────────
self.addEventListener('message', event => {
  if (event.data?.action === 'skipWaiting') {
    self.skipWaiting();
  }
  // 페이지 로드 시 버전 질의 — activate 시점 SW_UPDATED 메시지가
  // controllerchange 자동 리로드와 경쟁해 유실돼도 라벨이 항상 동기화되도록 함
  if (event.data?.action === 'getVersion' && event.source) {
    event.source.postMessage({ type: 'SW_VERSION', version: APP_VERSION });
  }
});
