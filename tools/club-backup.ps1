#requires -Version 7.5
param(
    [ValidateSet('Backup','Check','RestoreDemo')][string]$Mode='Backup',
    [switch]$Demo,
    [string]$Archive,
    [string]$DirectoryReference,
    [ValidateRange(2,365)][int]$Keep = 14
)
$ErrorActionPreference='Stop'
$project = if ($Demo) { 'demo-club' } else { 'club-expence' }
$folder = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) "ClubExpense\Snapshots\$project"
$null = [IO.Directory]::CreateDirectory($folder)
$scope = [Security.Cryptography.DataProtectionScope]::CurrentUser
$utf = [Text.UTF8Encoding]::new($false,$true)
$salt = $utf.GetBytes("ClubExpense-RTDB-v1/$project")
$demoUrl = 'http://127.0.0.1:9000/.json?ns=demo-club-default-rtdb'
$headers = @{Authorization='Bearer owner'}
function Read-ClubBackup([string]$Path) {
    $packed = [Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($Path),$salt,$scope)
    $inputStream = [IO.MemoryStream]::new($packed)
    $gzip = [IO.Compression.GZipStream]::new($inputStream,[IO.Compression.CompressionMode]::Decompress)
    $reader = [IO.StreamReader]::new($gzip,$utf)
    try { return $reader.ReadToEnd() } finally { $reader.Dispose() }
}
function Test-ClubPayload([string]$Json) {
    try { $data = ConvertFrom-Json -InputObject $Json -AsHashtable -DateKind String }
    catch { throw '백업 응답이 올바른 JSON이 아닙니다.' }
    if (!$data.users -or !$data.clubRegistry) { throw '회원 또는 클럽 자료 누락' }
}
if ($Mode -eq 'Backup') {
    if ($Demo) {
        $json = (Invoke-WebRequest -Uri $demoUrl -Headers $headers).Content
    } else {
        $json = firebase.cmd database:get / --project club-expence --instance club-expence-default-rtdb --non-interactive | Out-String
        if ($LASTEXITCODE -ne 0) { throw 'Firebase 백업 조회 실패' }
    }
    Test-ClubPayload $json
    $buffer = [IO.MemoryStream]::new()
    $gzip = [IO.Compression.GZipStream]::new($buffer,[IO.Compression.CompressionLevel]::Optimal,$true)
    try { $gzip.Write($utf.GetBytes($json)) } finally { $gzip.Dispose() }
    $encrypted = [Security.Cryptography.ProtectedData]::Protect($buffer.ToArray(),$salt,$scope)
    $Archive = Join-Path $folder ((Get-Date -Format 'yyyyMMdd-HHmmss-fff') + '.dpapi')
    $tempPath = $Archive + '.partial'
    [IO.File]::WriteAllBytes($tempPath,$encrypted)
    if ((Read-ClubBackup $tempPath) -cne $json) { throw '백업 대조 실패' }
    [IO.File]::Move($tempPath,$Archive)
} elseif (!$Archive) {
    $Archive = (Get-ChildItem -LiteralPath $folder -File -Filter '*.dpapi' | Sort-Object Name -Descending | Select-Object -First 1).FullName
}
$verified = Read-ClubBackup $Archive
Test-ClubPayload $verified
if ($Mode -eq 'RestoreDemo') {
    if (!$Demo) { throw '모의 데이터만 복원할 수 있습니다.' }
    $target = 'http://127.0.0.1:9000/.json?ns=demo-restore-' + [guid]::NewGuid().ToString('N')
    $null = Invoke-WebRequest -Method Put -Uri $target -Headers $headers -ContentType 'application/json' -Body $utf.GetBytes($verified)
    $copy = (Invoke-WebRequest -Uri $target -Headers $headers).Content
    if ($copy -cne $verified) { throw '모의 복원 대조 실패' }
}
Write-Output "$Mode OK $Archive"
if ($Mode -eq 'Backup') {
    $old = Get-ChildItem -LiteralPath $folder -File |
        Where-Object Name -Match '^\d{8}-\d{6}-\d{3}\.dpapi$' |
        Sort-Object Name -Descending | Select-Object -Skip $Keep
    foreach ($item in $old) { Remove-Item -LiteralPath $item.FullName }
}
$checker = Join-Path $PSScriptRoot 'check-club-data.js'
$verified | node $checker $DirectoryReference
if ($LASTEXITCODE -ne 0) { throw '백업 대조 결과 확인 필요' }
