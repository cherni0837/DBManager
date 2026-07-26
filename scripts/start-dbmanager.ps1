<#
    DBManager 개발 서버 실행 (백엔드 127.0.0.1:4000 + Vite 프론트엔드 :5173)

    기본 동작은 **백그라운드 실행**이다. 서버를 띄운 뒤 포트가 열리는지 확인하고
    바로 프롬프트를 돌려준다. 터미널을 닫아도 서버는 계속 돌아간다.

    -Foreground 를 주면 이 창에 물려서 실행한다(로그가 실시간으로 보이고 Ctrl+C 로 종료).
    로그온 자동 실행 작업(start-hidden.vbs)이 이 모드를 사용한다 — 작업 프로세스가
    서버 수명 동안 살아 있어야 스케줄러가 작업을 "실행 중"으로 유지하기 때문이다.

    "npm run dev" 로 두 서버를 함께 띄운다. dev 모드가 선택이 아니라 필수인 이유:
      - server/src/index.js 는 API 만 제공하고 정적 파일 서빙이 없다 → Vite 가 UI 제공자다.
      - 앱의 "서버 재시작" 버튼은 server/src/restart-trigger.json 을 쓰고 nodemon 이
        그 변경을 감지해 재시작하는 구조다(routes/system.js).
    따라서 "node index.js" 로 단독 실행하면 화면도 없고 재시작 기능도 죽는다.

    경로는 이 스크립트 위치 기준으로 잡으므로 프로젝트 폴더를 옮기거나 다른 PC 에
    clone 해도 수정 없이 동작한다.
#>

[CmdletBinding()]
param(
    # 이 창에 물려서 실행한다(로그 실시간 표시, Ctrl+C 로 종료).
    [switch]$Foreground
)

$ErrorActionPreference = 'Stop'

$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$logDir = Join-Path $projectRoot 'logs'
$logFile = Join-Path $logDir 'dbmanager.log'

if (-not (Test-Path $logDir)) {
    New-Item -ItemType Directory -Path $logDir | Out-Null
}

function Test-PortOpen {
    param([int]$Port)
    foreach ($address in '127.0.0.1', '::1') {
        $ip = [System.Net.IPAddress]::Parse($address)
        # 반드시 주소의 계열(AddressFamily)로 소켓을 만들어야 한다. Windows PowerShell 5.1
        # (.NET Framework)의 TcpClient 기본 생성자는 IPv4 전용이라 ::1 접속을 시도조차 못 하고,
        # PowerShell 7(.NET 5+)에서만 듀얼 스택으로 동작한다 — 이 차이로 오판한 전례가 있다.
        #
        # IPv4/IPv6 를 모두 확인해야 하는 이유: 백엔드는 app.listen(PORT,'127.0.0.1') 로 IPv4 에
        # 명시 바인딩하지만, Vite 는 host:'localhost' 라서 Windows 에서 ::1(IPv6) 로 붙는다.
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

# 이미 떠 있는지 먼저 확인한다. 중복 실행하면 Vite 는 5174 로 포트를 옮겨 붙고
# 백엔드는 EADDRINUSE 로 죽어서, "실행됐는데 화면이 이상한" 혼란스러운 상태가 된다.
#
# Get-NetTCPConnection 이 아니라 실제 TCP 접속을 시도한다 — 전자는 환경/권한에 따라
# 리스닝 중인 포트를 반환하지 못하는 경우가 있어(이 PC 에서 실제로 확인) 신뢰할 수 없다.
$busy = @(4000, 5173 | Where-Object { Test-PortOpen -Port $_ })
if ($busy.Count -gt 0) {
    Write-Host ("이미 실행 중입니다 (사용 중인 포트: {0})." -f ($busy -join ', ')) -ForegroundColor Yellow
    Write-Host '다시 시작하려면 stop-dbmanager.bat 으로 먼저 종료하세요.'
    Write-Host '  프론트엔드 : http://localhost:5173'
    exit 0
}

Add-Content -Path $logFile -Value ''
Add-Content -Path $logFile -Value ("===== start {0} =====" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'))

if ($Foreground) {
    Write-Host 'DBManager 서버를 시작합니다 (이 창에 물려서 실행).' -ForegroundColor Cyan
    Write-Host '  프론트엔드 : http://localhost:5173'
    Write-Host '  백엔드     : http://127.0.0.1:4000'
    Write-Host ("  로그       : {0}" -f $logFile)
    Write-Host ''
    Write-Host '이 창을 닫거나 Ctrl+C 를 누르면 서버가 종료됩니다.' -ForegroundColor DarkGray
    Write-Host ''

    Push-Location $projectRoot
    try {
        # cmd /c 로 감싸는 이유: npm 은 Windows 에서 npm.cmd 배치라 PowerShell 이 직접
        # 실행하면 종료 코드 전달이 불안정하다.
        & cmd /c "npm run dev >> `"$logFile`" 2>&1"
    } finally {
        Add-Content -Path $logFile -Value ("===== exit {0} =====" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'))
        Pop-Location
    }
    exit 0
}

# ── 백그라운드 실행 (기본) ────────────────────────────────────────────────────
# -WindowStyle Hidden 이 핵심이다. 이러면 새 프로세스가 자기만의 (숨겨진) 콘솔을 갖게 되어
# 이 터미널의 Ctrl+C / 창 닫기 이벤트를 상속받지 않는다. -NoNewWindow 를 쓰면 부모 콘솔을
# 공유해서 터미널을 닫는 순간 서버도 함께 죽는다.
Write-Host 'DBManager 서버를 백그라운드로 시작합니다...' -ForegroundColor Cyan

Start-Process -FilePath 'cmd.exe' `
    -ArgumentList '/c', "npm run dev >> `"$logFile`" 2>&1" `
    -WorkingDirectory $projectRoot `
    -WindowStyle Hidden | Out-Null

# 백그라운드 실행은 조용히 실패하기 쉬우므로 포트가 실제로 열리는지 확인한다.
$deadline = (Get-Date).AddSeconds(40)
$ready = @{ 4000 = $false; 5173 = $false }
while ((Get-Date) -lt $deadline) {
    foreach ($port in 4000, 5173) {
        if (-not $ready[$port]) { $ready[$port] = Test-PortOpen -Port $port }
    }
    if ($ready[4000] -and $ready[5173]) { break }
    Start-Sleep -Milliseconds 500
}

Write-Host ''
if ($ready[4000] -and $ready[5173]) {
    Write-Host '실행 완료.' -ForegroundColor Green
    Write-Host '  프론트엔드 : http://localhost:5173'
    Write-Host '  백엔드     : http://127.0.0.1:4000'
    Write-Host ("  로그       : {0}" -f $logFile)
    Write-Host ''
    Write-Host '이 창을 닫아도 서버는 계속 실행됩니다. 종료는 stop-dbmanager.bat 을 쓰세요.' -ForegroundColor DarkGray
    exit 0
}

Write-Host '기동을 확인하지 못했습니다.' -ForegroundColor Red
Write-Host ("  백엔드 4000     : {0}" -f $(if ($ready[4000]) { 'OK' } else { '응답 없음' }))
Write-Host ("  프론트엔드 5173 : {0}" -f $(if ($ready[5173]) { 'OK' } else { '응답 없음' }))
Write-Host ''
Write-Host ("로그 마지막 20줄 ({0}):" -f $logFile) -ForegroundColor Yellow
Get-Content -Path $logFile -Tail 20 | ForEach-Object { Write-Host ("  {0}" -f $_) }
exit 1
