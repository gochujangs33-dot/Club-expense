#requires -Version 7.5
# 현재 Windows 사용자로만 실행한다. 로그인 자격 증명을 작업 정의에 넣지 않는다.
[CmdletBinding(SupportsShouldProcess)]
param([ValidateRange(0,23)][int]$Hour=9)
$ErrorActionPreference = 'Stop'
$taskName = 'ClubExpense-RTDB-Daily'
$script = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot 'club-backup.ps1')).Path
$program = (Get-Command pwsh.exe).Source
$user = [Security.Principal.WindowsIdentity]::GetCurrent().Name
$action = New-ScheduledTaskAction -Execute $program -Argument ('-NoProfile -NonInteractive -WindowStyle Hidden -File "' + $script + '"') -WorkingDirectory $PSScriptRoot
$trigger = New-ScheduledTaskTrigger -Daily -At ([datetime]::Today.AddHours($Hour))
$principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 30)
if ($PSCmdlet.ShouldProcess($taskName,'매일 정산 DB 암호화 백업 등록')) {
    Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Principal $principal -Settings $settings
}
