# 정산 DB 점검 및 복구

PowerShell 7.5 이상과 Firebase CLI가 필요하다. 백업은 RTDB 데이터만 포함하며 인증 계정, DB 규칙, 메일 첨부는 포함하지 않는다.

운영 보관 승인 후 `pwsh -File tools/schedule-club-backup.ps1`로 현재 사용자 작업을 등록한다. 매일 PC 현지 시각 오전 9시 실행하며 로그인과 Firebase CLI 인증이 필요하다. 작업 스케줄러의 마지막 실행 결과가 0인지 확인한다. 백업과 대조에 실패하면 0 이외의 값이 반환된다.

* 에뮬레이터를 demo-club 프로젝트로 실행한 뒤 `pwsh -File tools/club-backup.ps1 -Demo`로 백업하고 `pwsh -File tools/club-backup.ps1 -Demo -Mode RestoreDemo`로 별도 로컬 DB에 복원하고 비교한다.
* 운영 자료의 로컬 보관 승인을 받은 경우에만 -Demo 없이 실행한다. Windows 사용자 계정의 DPAPI로 암호화해 LocalAppData 아래 ClubExpense/Snapshots/club-expence에 저장한다. 복호화 대조 후 최신 14개를 유지한다. Windows 계정·프로필 또는 디스크 손실 시 복호화하지 못할 수 있다.
* `-Mode Check`는 최신 백업을 확인한다. `-Archive`로 파일을 지정할 수 있다. `-DirectoryReference`에는 회사에서 승인한 JSON 배열(각 항목의 employeeId와 email은 문자열)을 지정한다. 사번 앞의 0을 보존한다. 대조표를 저장소에 넣지 않는다. compared가 0이면 메일 소유자를 검증하지 않은 것이다.
* 운영 복구는 자동 실행하지 않는다. 먼저 대상 시점과 복원 범위를 확정하고 현재 상태를 별도로 백업한다. 원본 계정에서 복호화한 뒤 격리된 DB에서 누적액·삭제 기록·회원 연결을 검증한다. 관리자 승인 후 변경 경로만 복원하고 대조를 반복한다.
