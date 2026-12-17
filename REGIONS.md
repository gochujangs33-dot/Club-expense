# 지역 운영 및 잠금 관리

## 현재 운영 설정

운영 프로젝트는 club-expence, Hosting 사이트는 3m-club-expense다. 공개 지역은 동탄 한 곳이다. 총회장 기능과 추가 지역은 사용자의 별도 개방 요청 전까지 유지한다. 자동으로 개방되는 시점은 없다.

- js/region-release.js의 areas는 가입과 정산을 허용하는 지역이며 developerAreas는 개발자 조회에만 추가하는 지역이다. 규칙은 node tools/build-database-rules.js database.rules.json으로 생성하고 Hosting은 node tools/build-hosting.js로 준비한다. 개발자 조회를 위해 national 화면 파일을 포함한다. 직접 주소 접근 시 자료를 불러오지 않으며 서버에서 읽기와 쓰기 자격을 독립적으로 검증한다.
- 개발자는 **총회장 · 전체 지역 조회**에서 공개 전에도 동탄·나주·여의도 자료를 조회할 수 있다. 이 메뉴는 nationalControl의 활성화 값이나 총회장 지정을 바꾸지 않는다. 미공개 지역은 개인 저장 경로를 제외한 공유 운영 자료에 읽기 규칙만 생성한다.
- 통합 화면에서 개발자는 전사 공통 정산 규정을 편집할 수 있다. 동탄 관리자 페이지와 연도별 설정을 공유하며 총회장 잠금을 해제해도 동탄 회장과 개발자의 규정 수정 권한을 유지한다. 지역·권한 관리의 동탄 운영진은 기존 회원 직책과 지역별 이관·해제를 함께 확인한다.
- 총회장 권한은 기존 지역 회장과 구분한다. 추후 개방에는 사용자 요청과 실제 계정 확인이 필요하다. 운영 설정을 변경하고 재검증해 배포한 뒤 서버 관리 권한으로 nationalControl/uid에 지정된 인증 계정 UID와 nationalControl/enabled에 true가 있어야 한다. 브라우저 사용자는 활성화 값을 바꿀 수 없다. 운영 중 재잠금 시 enabled를 먼저 false로 내리고 잠금 빌드와 규칙을 적용한다.
- 지역을 추가할 때 동탄을 유지하고 공개 지역에 승인된 지역 ID만 추가한다. 첫 회장은 해당 지역의 로그인한 회원 중 선출된 사람을 개발자가 한 번 지정한다. 이후에는 현 회장만 이관할 수 있다. 기존 사용자 계정 및 정산 기록은 복사하거나 다른 경로로 옮기지 않는다.
- 미지정 지역의 인원, 회장, 예산을 시안 데이터로 채우지 않는다. 등록된 클럽의 운영 종료는 해당 클럽 정보와 기존 이력을 보존한다. 연말 잔액 이월이나 반납을 자동으로 실행하지 않는다.

## 저장 및 백업

지역 회장 또는 개발자가 지역 운영진 카드에서 연도별 보관 및 백업을 실행한다. 지역을 바꿔도 동탄의 기존 경로는 그대로다. 전사원 기본 명부는 공유 경로 하나를 사용한다. 신규 지역의 정산 횟수는 별도 attendance 경로에서 집계하며 동탄 명부를 덮어쓰지 않는다.

- yearlyArchives/{지역}/{연도}/{버전}은 서버의 읽기 전용 보관본이다. 연도별 색인 archiveIndex에서 최신 버전을 찾고 선택한 클럽만 읽어 압축 해제한다. 같은 연도에 다시 보관하면 새 버전을 만든다.
- 별도 .clubbackup 파일은 JSON을 gzip으로 압축하고 12자 이상의 사용자 암호에서 PBKDF2-SHA256으로 파생한 키와 AES-GCM으로 암호화한다. 암호는 저장하지 않는다. 파일과 암호는 회사가 승인한 별도 장소에서 관리한다.
- 백업 전 메모리에서 복호화하고 원본을 대조한다. 파일 선택으로 다시 검증할 수 있다. 원본 자동 삭제 및 운영 DB 자동 덮어쓰기는 하지 않는다. 사진·영수증 원본은 기존 정책에 따라 정산서 엑셀에서 확인한다.
- 이 기능은 사용자가 실행하는 지역별 결산 자료 보관이다. Firebase 인증 계정과 서버 전체의 재해 복구는 별도 범위로 tools/backup-guide.md를 따른다.

## 로컬 검증

테스트는 로컬 demo-club 전용 에뮬레이터에 가상 계정을 만들며 테스트용 키를 덮어쓴다. 다른 용도로 사용하는 로컬 데이터베이스와 공유하지 않는다.

1. firebase emulators:start --only auth,database --project demo-club
2. 별도 터미널에서 node tests/region-server.js 실행
3. node tests/region-mode.js expanded 실행 후 node tests/verify_regions.js 및 node tests/verify_region_browser.js --national
4. node tests/region-mode.js locked 실행 후 node tests/verify_public_regions.js, node tests/verify_membership.js 및 node tests/verify_region_browser.js
5. node tests/verify_core.js 및 node tests/verify_year.js, 앱과 서비스워커 문법 및 실제 브라우저 확인

테스트용 웹 서버는 loopback에서만 실행한다. 공개 전환 테스트는 별도 임시 규칙을 로컬 에뮬레이터에만 보내며 실제 공개 지역과 총회장 설정을 바꾸지 않는다. 메일 발송 검증은 네트워크를 가로채 전송 주소와 엑셀 첨부를 확인한다. 테스트 계정의 메일을 외부로 보내지 않는다.
