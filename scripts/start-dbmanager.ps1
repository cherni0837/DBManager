<#
    DBManager 개발 서버 실행 (백엔드 127.0.0.1:4000 + Vite 프론트엔드 :5173)

    "npm run dev" 로 둘을 함께 띄운다. dev 모드가 선택이 아니라 필수인 이유:
      - server/src/index.js 는 API 만 제공하고 정적 파일 서빙이 없다 → Vite 가 UI 제공자다.
      - 앱의 "서버 재시작" 버튼은 server/src/restart-trigger.json 을 쓰고 nodemon 이
        그 변경을 감지해 재시작하는 구조다(routes/system.js).
    따라서 "node index.js" 로 단독 실행하면 화면도 없고 재시작 기능도 죽는다.

    경로는 이 스크립트 위치 기준으로 잡으므로 프로젝트 폴더를 옮기거나 다른 PC 에
    clone 해도 수정 없이 동작한다.
#>

$ErrorActionPreference = 'Stop'

$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$logDir = Join-Path $projectRoot 'logs'
$logFile = Join-Path $logDir 'dbmanager.log'

if (-not (Test-Path $logDir)) {
    New-Item -ItemType Directory -Path $logDir | Out-Null
}

# 이미 떠 있는지 먼저 확인한다. 중복 실행하면 Vite 는 5174 로 포트를 옮겨 붙고
# 백엔드는 EADDRINUSE 로 죽어서, "실행됐는데 화면이 이상한" 혼란스러운 상태가 된다.
#
# Get-NetTCPConnection 이 아니라 실제 TCP 접속을 시도한다 — 전자는 환경/권한에 따라
# 리스닝 중인 포트를 반환하지 못하는 경우가 있어(이 PC 에서 실제로 확인) 신뢰할 수 없다.
# IPv4/IPv6 를 모두 시도해야 한다: 백엔드는 app.listen(PORT, '127.0.0.1') 로 IPv4 에
# 명시 바인딩하지만, Vite 는 host:'localhost' 라서 Windows 에서 ::1(IPv6) 로 붙는다.
# 127.0.0.1 만 확인하면 Vite 가 떠 있는데도 "안 떠 있다"고 오판한다(실제로 확인).
function Test-PortOpen {
    param([int]$Port)
    foreach ($address in '127.0.0.1', '::1') {
        $ip = [System.Net.IPAddress]::Parse($address)
        # 반드시 주소의 계열(AddressFamily)로 소켓을 만들어야 한다. Windows PowerShell 5.1
        # (.NET Framework)의 TcpClient 기본 생성자는 IPv4 전용이라 ::1 접속을 시도조차 못 하고,
        # PowerShell 7(.NET 5+)에서만 듀얼 스택으로 동작한다 — 이 차이로 오판한 전례가 있다.
        $client = [System.Net.Sockets.TcpClient]::new($ip.AddressFamily)
        try {
            if ($client.ConnectAsync($ip, $Port).Wait(400)) { return $true }
        } catch {
            # 해당 주소로 열려 있지 않음(연결 거부/계열 없음) — 다음 주소로 넘어간다
        } finally {
            $client.Dispose()
        }
    }
    return $false
}

$busy = @(4000, 5173 | Where-Object { Test-PortOpen -Port $_ })
if ($busy.Count -gt 0) {
    Write-Host ("이미 실행 중입니다 (사용 중인 포트: {0})." -f ($busy -join ', ')) -ForegroundColor Yellow
    Write-Host '다시 시작하려면 stop-dbmanager.bat 으로 먼저 종료하세요.'
    Write-Host '  프론트엔드 : http://localhost:5173'
    exit 0
}

Add-Content -Path $logFile -Value ''
Add-Content -Path $logFile -Value ("===== start {0} =====" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'))

Write-Host 'DBManager 서버를 시작합니다...' -ForegroundColor Cyan
Write-Host '  프론트엔드 : http://localhost:5173'
Write-Host '  백엔드     : http://127.0.0.1:4000'
Write-Host ("  로그       : {0}" -f $logFile)
Write-Host ''
Write-Host '이 창을 닫거나 Ctrl+C 를 누르면 서버가 종료됩니다.' -ForegroundColor DarkGray
Write-Host ''

Push-Location $projectRoot
try {
    # npm 출력을 로그 파일에도 남긴다. cmd /c 로 감싸는 이유: npm 은 Windows 에서
    # npm.cmd 배치라 PowerShell 이 직접 실행하면 종료 코드 전달이 불안정하다.
    & cmd /c "npm run dev >> `"$logFile`" 2>&1"
} finally {
    Add-Content -Path $logFile -Value ("===== exit {0} =====" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'))
    Pop-Location
}
