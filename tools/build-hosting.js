#!/usr/bin/env node
// Firebase Hosting 배포 폴더(hosting-public/) 생성 — 앱 실행에 필요한 파일만 허용 목록으로 복사한다.
// 문서·스크린샷·PPT·서명키·명부 등은 절대 올라가지 않도록 "제외 목록"이 아니라 "허용 목록" 방식.
// 사용: node tools/build-hosting.js  (firebase deploy 시 predeploy 로 자동 실행)
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'hosting-public');

// 개별 파일
const FILES = [
  'index.html',
  'app.js',
  'sw.js',
  'manifest.json',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'google_apps_script_email.gs', // 설정 화면의 "Apps Script 코드 보기"에서 사용
  'assets/people_gathering_teamwork.jpg',
  'assets/login-bg.jpg', // 로그인 화면 배경 (v1.7.194)
  'assets/3m_teamwork_gathering_center.gif',
];
// 폴더: 해당 확장자만, 하위 폴더 없이
const DIRS = [
  { dir: 'css', ext: ['.css'] },
  { dir: 'js', ext: ['.js'] },
  { dir: 'lib', ext: ['.js', '.xlsx'] },
];

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

let count = 0;
function copy(rel) {
  const src = path.join(ROOT, rel);
  const dst = path.join(OUT, rel);
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.copyFileSync(src, dst);
  count++;
}

for (const f of FILES) {
  if (!fs.existsSync(path.join(ROOT, f))) throw new Error('필수 파일 없음: ' + f);
  copy(f);
}
for (const { dir, ext, optional } of DIRS) {
  const abs = path.join(ROOT, dir);
  if (!fs.existsSync(abs)) {
    if (optional) continue;
    throw new Error('필수 폴더 없음: ' + dir);
  }
  for (const name of fs.readdirSync(abs)) {
    const full = path.join(abs, name);
    if (!fs.statSync(full).isFile()) continue;
    if (!ext.includes(path.extname(name).toLowerCase())) continue;
    copy(path.join(dir, name));
  }
}

const release = require('../js/region-release');
// 통합 화면은 개발자도 사용한다. 데이터와 쓰기 권한은 DB 규칙에서 별도로 확인한다.
if (release.national || release.developerAreas) {
  for (const f of ['index.html','dashboard.js','analysis.js','insights.js','clubs.js','reports.js','style.css','comparison.js','comparison.css']) copy('national/'+f);
}

// sw.js 캐시 목록의 로컬 파일이 모두 포함됐는지 검사 (누락 시 오프라인·설치 실패)
const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
const listed = [...sw.matchAll(/'\.\/([^']+)'/g)].map(m => m[1]);
const missing = listed.filter(p => !fs.existsSync(path.join(OUT, p)));
if (missing.length) throw new Error('sw.js ASSETS 중 배포 폴더에 없는 파일: ' + missing.join(', '));

console.log(`hosting-public/ 준비 완료: 파일 ${count}개`);

