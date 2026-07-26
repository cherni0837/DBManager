<#
    DBManager 개발 서버(백엔드 4000 + Vite 5173)를 종료한다.

    두 가지 방법으로 대상 프로세스를 찾아 합집합을 종료한다:
      1) 4000/5173 포트를 LISTEN 중인 프로세스 — 확실하지만 nodemon 부모 프로세스처럼
         포트를 직접 잡지 않는 프로세스는 놓친다.
      2) 명령줄에 이 프로젝트 경로가 포함된 node.exe — nodemon/vite 부모까지 잡는다.

    프로젝트 경로로 한정하는 이유: 이 PC에서 돌고 있는 다른 node 프로세스
    (예: 다른 프로젝트의 개발 서버, 에디터 확장)를 같이 죽이지 않기 위함이다.
#>

$ErrorActionPreference = 'Stop'

$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$targets = [System.Collections.Generic.HashSet[int]]::new()

# 1) 지정 포트를 LISTEN 중인 프로세스
foreach ($port in 4000, 5173) {
    try {
        Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction Stop |
            ForEach-Object { [void]$targets.Add([int]$_.OwningProcess) }
    } catch {
        # 포트가 안 열려 있으면 Get-NetTCPConnection 이 예외를 던진다 — 정상 상황이므로 무시
    }
}

# 2) 명령줄에 프로젝트 경로가 들어간 node.exe
Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" -ErrorAction SilentlyContinue |
    Where-Object { $_.CommandLine -and $_.CommandLine -like "*$projectRoot*" } |
    ForEach-Object { [void]$targets.Add([int]$_.ProcessId) }

if ($targets.Count -eq 0) {
    Write-Host 'DBManager 서버가 실행 중이 아닙니다.'
    exit 0
}

# $pid 는 PowerShell 자동 변수(현재 프로세스 ID, 읽기 전용)라 반복 변수로 쓸 수 없다.
foreach ($procId in $targets) {
    $proc = Get-Process -Id $procId -ErrorAction SilentlyContinue
    if (-not $proc) { continue }
    Write-Host ("종료: PID {0} ({1})" -f $procId, $proc.ProcessName)
    Stop-Process -Id $procId -Force -ErrorAction SilentlyContinue
}

Write-Host 'DBManager 서버를 종료했습니다.'
