# 정산 DB 점검 및 복구

## 지역별 월말·연말 자동 보관

2026년 12월부터 한국 시간 기준으로 마감한다. Windows 작업 `ClubExpense-PeriodClose`가 매일 00시 05분과 현재 사용자 로그인 때 누락된 월만 확인한다. 매월 1일 직전 월까지의 연중 누적 자료를 Firebase에 보관하고 1월 1일에는 12월본과 연말본을 각각 생성한다. 웹앱을 열어둘 필요가 없다.

- 이 PC와 사용자 로그인이 필요하다. PC가 꺼져 있거나 연결이 끊겨 있으면 다음 실행 때 당시 남아 있는 정산일 기준 이력과 조회 시점의 연도별 배정액·규정으로 보완한다. 마감 뒤의 수정 사항까지 과거 시점으로 되돌릴 수는 없다. 연간 결산의 보관 일시가 실제 저장 시각이다.
- 지역별 정산 이력, 클럽 정보와 예산, 정산 규정, 관련 변경 기록을 담는다. 기존 연간 보관과 동일하게 사진과 영수증 원본은 제외한다. 계정, DB 규칙, 전체 DB 복구용 사본은 포함하지 않는다.
- Node.js와 현재 Windows 사용자의 Firebase CLI 프로젝트 로그인을 사용한다. Firebase CLI는 사용자 npm 전역 설치 경로에 있어야 한다. 예약 작업은 `tools/period-close.js`를 직접 실행하므로 작업 폴더를 이동하거나 CLI를 교체한 경우 재점검한다.
- 실행 결과는 `Get-ScheduledTaskInfo -TaskName ClubExpense-PeriodClose`로 확인한다. 0이면 성공이다. 실패하면 15분 간격으로 최대 3회 재시도한다. 로그인 상태를 확인한 후 `Start-ScheduledTask -TaskName ClubExpense-PeriodClose`로 재시도할 수 있다.
- 별도 PC로 이전할 때 한국 시간대에서 `tools/schedule-period-close.ps1`을 한 번 실행한다. 자동 보관만 중지하려면 `Disable-ScheduledTask -TaskName ClubExpense-PeriodClose`를 사용한다.
- 보관본은 `yearlyArchives/{지역}/{연도}/!auto-YYYY-MM`과 `!auto-YYYY-year`에 최초 한 번만 저장한다. 저장한 뒤 대조가 끝나면 같은 키의 `archiveIndex`에 집계와 보관 시각을 추가한다. 기존 수동 보관본은 별개로 유지한다.

## 전체 DB 파일 백업

PowerShell 7.5 이상과 Firebase CLI가 필요하다. 백업은 RTDB 데이터만 포함하며 인증 계정, DB 규칙, 메일 첨부는 포함하지 않는다.

운영 보관 승인 후 `pwsh -File tools/schedule-club-backup.ps1`로 현재 사용자 작업을 등록한다. 매일 PC 현지 시각 오전 9시 실행하며 로그인과 Firebase CLI 인증이 필요하다. 작업 스케줄러의 마지막 실행 결과가 0인지 확인한다. 백업과 대조에 실패하면 0 이외의 값이 반환된다.

* 에뮬레이터를 demo-club 프로젝트로 실행한 뒤 `pwsh -File tools/club-backup.ps1 -Demo`로 백업하고 `pwsh -File tools/club-backup.ps1 -Demo -Mode RestoreDemo`로 별도 로컬 DB에 복원하고 비교한다.
* 운영 자료의 로컬 보관 승인을 받은 경우에만 -Demo 없이 실행한다. Windows 사용자 계정의 DPAPI로 암호화해 LocalAppData 아래 ClubExpense/Snapshots/club-expence에 저장한다. 복호화 대조 후 최신 14개를 유지한다. Windows 계정·프로필 또는 디스크 손실 시 복호화하지 못할 수 있다.
* `-Mode Check`는 최신 백업을 확인한다. `-Archive`로 파일을 지정할 수 있다. `-DirectoryReference`에는 회사에서 승인한 JSON 배열(각 항목의 employeeId와 email은 문자열)을 지정한다. 사번 앞의 0을 보존한다. 대조표를 저장소에 넣지 않는다. compared가 0이면 메일 소유자를 검증하지 않은 것이다.
* 운영 복구는 자동 실행하지 않는다. 먼저 대상 시점과 복원 범위를 확정하고 현재 상태를 별도로 백업한다. 원본 계정에서 복호화한 뒤 격리된 DB에서 누적액·삭제 기록·회원 연결을 검증한다. 관리자 승인 후 변경 경로만 복원하고 대조를 반복한다.
