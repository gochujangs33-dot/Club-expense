# 한국 시간대 Windows에서 현재 사용자로만 실행한다. 비밀번호 및 인증 토큰을 작업에 넣지 않는다.
[CmdletBinding()]
param()
$ErrorActionPreference='Stop'
if ((Get-TimeZone).Id -ne 'Korea Standard Time') {throw '한국 표준시 PC에서 등록하세요.'}
$taskName='ClubExpense-PeriodClose'
$script=(Resolve-Path -LiteralPath (Join-Path $PSScriptRoot 'period-close.js')).Path
$node=(Get-Command node.exe).Source
$user=[Security.Principal.WindowsIdentity]::GetCurrent().Name
$ps=(Get-Command powershell.exe).Source
$action=New-ScheduledTaskAction -Execute $ps -Argument ('-WindowStyle Hidden -NoProfile -NonInteractive -Command "& ''{0}'' ''{1}''; exit $LASTEXITCODE"' -f $node.Replace("'","''"),$script.Replace("'","''")) -WorkingDirectory $PSScriptRoot
$daily=New-ScheduledTaskTrigger -Daily -At ([datetime]::Today.AddMinutes(5))
$login=New-ScheduledTaskTrigger -AtLogOn -User $user
$principal=New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
$settings=New-ScheduledTaskSettingsSet -StartWhenAvailable -MultipleInstances IgnoreNew -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 15) -ExecutionTimeLimit (New-TimeSpan -Minutes 40)
Register-ScheduledTask -TaskName $taskName -Description '클럽 비용 정산 월말·연말 보관 및 누락 기간 재확인' -Action $action -Trigger @($daily,$login) -Principal $principal -Settings $settings
