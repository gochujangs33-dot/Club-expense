#!/usr/bin/env node
// 개인정보 수집·이용 동의서 원문 보관 + 문구 지문(SHA-256) 계산 (v1.7.191)
// js/new-auth.js 의 CONSENT 를 그대로 읽어 '개인정보_동의서_{버전}.md' 를 만든다.
// 회원 기록(users/{uid}/consent/textHash)·작업 로그(동의서지문)의 값과 이 파일의 지문이 같으면 그 문구에 동의한 것이다.
// 사용: node tools/consent-hash.js        (동의서 문구·버전을 바꿨을 때마다 실행해 새 버전 파일을 저장소에 남길 것)
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..');
const src = fs.readFileSync(path.join(ROOT, 'js', 'new-auth.js'), 'utf8');
const m = src.match(/const CONSENT = (\{[\s\S]*?\n {4}\});/);
if (!m) throw new Error('js/new-auth.js 에서 CONSENT 를 찾지 못했습니다');
const CONSENT = Function(`return (${m[1]});`)();

// 앱(new-auth.js consentHash)과 같은 방식: JSON.stringify({version, sections, note}) → SHA-256
const text = JSON.stringify({ version: CONSENT.version, sections: CONSENT.sections, note: CONSENT.note });
const hash = crypto.createHash('sha256').update(text, 'utf8').digest('hex');

const out = path.join(ROOT, `개인정보_동의서_${CONSENT.version}.md`);
const md = [
  `# 개인정보 수집·이용 동의서 (${CONSENT.version})`,
  '',
  '계정 전환 화면과 신규 가입 화면에 똑같이 표시되는 동의서 원문입니다 (출처: `js/new-auth.js` `CONSENT`).',
  '회원이 동의하면 `users/{계정}/consent` 에 버전·문구 지문·서버 시각이 저장되고, 작업 로그에 "개인정보 수집 동의" 항목이 남습니다.',
  '',
  ...CONSENT.sections.flatMap(([title, body]) => [`**${title}**`, '', body, '']),
  `※ ${CONSENT.note}`,
  '',
  '---',
  '',
  `- 버전: \`${CONSENT.version}\``,
  `- 문구 지문(SHA-256): \`${hash}\``,
  '- 지문 계산 방식: `JSON.stringify({ version, sections, note })` 의 UTF-8 SHA-256 — `node tools/consent-hash.js` 로 다시 계산해 대조',
  ''
].join('\n');
fs.writeFileSync(out, md);
console.log(`${path.basename(out)} 저장, 지문 ${hash}`);
