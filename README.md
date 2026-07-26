# DBManager

여러 MySQL/MariaDB 서버를 하나의 웹 화면에서 관리하는 **담당자 PC 전용** DB 관리 도구.
테이블 데이터 관리, SQL 실행, 스키마 관리, ERD, 서버 모니터링, DB 계정·권한 관리를 제공한다.

> ⚠️ 외부 네트워크 공개를 전제로 하지 않는다. 백엔드는 `127.0.0.1`에만 바인딩되며,
> 담당자 컴퓨터 안에서만 실행하는 것을 전제로 설계되었다.

## 주요 기능

| 구분 | 기능 |
|---|---|
| 연결 관리 | `.env`에 등록된 여러 DB 서버 선택 |
| 데이터 관리 | 테이블 행 조회·추가·수정·삭제 |
| SQL 실행 | SQL 작성·실행, 결과 및 실행 이력 확인 |
| 스키마 | 테이블·컬럼·인덱스·설명 관리 |
| ERD | 외래 키 기반 관계도 조회 |
| 사용자·권한 | DB 계정, 용도 메모, 테이블별 권한 관리 |
| 모니터링 | 서버 상태와 프로세스 목록 확인 |

## 기술 구성

| 영역 | 구성 |
|---|---|
| 프론트엔드 | React, Vite, Ant Design |
| 백엔드 | Node.js, Express |
| DB 드라이버 | mysql2 |
| SQL 편집기 | CodeMirror |
| ERD | React Flow, Dagre |

npm workspaces 구조이며, 루트에서 `server`와 `client`를 함께 실행한다.

## 설치

Node.js 20 이상이 필요하다.

```powershell
npm install
Copy-Item .env.example .env
```

`.env`에 최초 로그인 비밀번호(`ACCESS_PASSWORD`)와 DB 연결 정보를 채운다.
연결은 `DB1_*`부터 번호가 **연속**되어야 하며, 끊기는 지점까지만 인식된다.

## 실행

```powershell
npm run dev
```

| 구성 | 기본 주소 |
|---|---|
| 프론트엔드 | `http://localhost:5173` |
| 백엔드 | `http://127.0.0.1:4000` |

브라우저에서 `http://localhost:5173`으로 접속한다.

### 실행/종료 스크립트 (Windows)

터미널을 열지 않고 탐색기에서 더블클릭으로 쓸 수 있다. 경로를 하드코딩하지 않으므로 프로젝트 폴더를 옮겨도 그대로 동작한다.

| 파일 | 용도 |
|---|---|
| `scripts/start-dbmanager.bat` | 서버 시작. **기본이 백그라운드**로, 포트가 열린 것을 확인한 뒤 프롬프트를 돌려준다 |
| `scripts/stop-dbmanager.bat` | 서버 종료. 이 프로젝트 경로에서 실행 중인 node 프로세스만 골라 종료한다 |
| `scripts/start-hidden.vbs` | 콘솔 창 없이 시작 (자동 실행 작업이 사용) |

```powershell
scripts\start-dbmanager.bat              # 백그라운드 (기본) — 터미널을 닫아도 계속 실행
scripts\start-dbmanager.bat -Foreground  # 이 창에 물려서 실행 — 로그 실시간 표시, Ctrl+C 로 종료
scripts\stop-dbmanager.bat               # 종료
```

이미 실행 중이면 중복 실행을 막고 안내만 한다(중복 실행 시 Vite는 5174로 포트를 옮기고 백엔드는 `EADDRINUSE`로 죽어 혼란스러운 상태가 되기 때문). 실행 로그는 `logs/dbmanager.log`에 쌓인다(형상 관리 제외).

> 백그라운드 실행은 `Start-Process -WindowStyle Hidden`으로 띄운다. 이러면 새 프로세스가 자기만의 숨겨진 콘솔을 가져
> 부모 터미널의 Ctrl+C·창 닫기 이벤트를 상속받지 않는다. `-NoNewWindow`는 부모 콘솔을 공유하므로 터미널을 닫으면 서버도 함께 죽는다.

> 스크립트 인코딩 규칙: **한글은 `.ps1` 파일에만 두고 UTF-8 BOM으로 저장**하며, `.bat`과 `.vbs`는 ASCII 전용 래퍼로 유지한다.
> `cmd.exe`는 배치 파일을 바이트 오프셋으로 읽어 나가기 때문에 주석에 한글(멀티바이트)이 있으면 파서가 어긋나 엉뚱한 명령을 실행하려 든다.
> `wscript.exe`도 `.vbs`를 UTF-16이 아니면 ANSI로 읽는다.

### 로그온 시 자동 실행

작업 스케줄러에 `DBManager 자동 실행` 작업으로 등록되어 있다. 로그온 **20초 후** 창 없이 서버가 시작된다. 관리자 권한은 필요하지 않다.

작업 상태는 실행 직후에도 `Running`이 아니라 `Ready`로 표시된다 — `start-hidden.vbs`가 서버를 띄운 뒤 기다리지 않고 바로 끝나기 때문이며, 서버는 완료된 작업의 자손 프로세스로 계속 실행된다. 정상 동작이므로 "작업이 안 떠 있다"고 오해하지 말 것.

```powershell
# 상태 확인
Get-ScheduledTaskInfo -TaskName "DBManager 자동 실행"

# 지금 즉시 실행 (로그온 기다리지 않고)
Start-ScheduledTask -TaskName "DBManager 자동 실행"

# 자동 실행 해제
Unregister-ScheduledTask -TaskName "DBManager 자동 실행" -Confirm:$false
```

Windows 서비스가 아니라 **로그온 작업**으로 등록한 이유: 이 앱은 담당자가 브라우저로 접속해서 쓰는 도구라 로그온하지 않은 상태에서 떠 있을 이유가 없고, 서비스 방식은 관리자 권한이 필요하며 과거 이 프로젝트에서 래퍼 설정 파일 유실로 기동 불가한 유령 서비스가 남는 문제가 있었다.

## 보안 주의사항

- **`.env`는 절대 커밋하지 않는다.** DB 마스터 계정 정보를 포함한다 (`.gitignore`에 등록되어 있음).
- 최초 로그인 후 비밀번호는 로컬 파일에 해시로 저장되므로, `.env`에서 `ACCESS_PASSWORD`를 제거한다.
- 일상 연결은 최소권한 계정을 사용하고, 고권한 계정은 승인된 작업 기간에만 사용한다.
- 데이터 변경 작업에는 로그인 비밀번호 재확인이 필요하다.
- 앱 비밀번호 해시와 계정 용도 메모는 담당자 PC의 로컬 파일(`server/data/`)에만 저장되며 형상 관리 대상이 아니다.

## 문서

상세 문서는 [`docs/confluence/`](docs/confluence/)에 있다.

| 문서 | 내용 |
|---|---|
| [01 프로젝트 개요](docs/confluence/01-프로젝트-개요.md) | 목적·대상·범위 |
| [02 설치 및 실행](docs/confluence/02-설치-및-실행.md) | 설치, 환경 설정, 최초 로그인 |
| [03 시스템 아키텍처](docs/confluence/03-시스템-아키텍처.md) | 구성 요소와 데이터 흐름 |
| [04 기능 사용 가이드](docs/confluence/04-기능-사용-가이드.md) | 화면별 사용법 |
| [05 환경 설정 레퍼런스](docs/confluence/05-환경-설정-레퍼런스.md) | `.env` 항목 전체 |
| [06 보안 설계](docs/confluence/06-보안-설계.md) | 바인딩·CORS·인증 설계 |
| [07 API 레퍼런스](docs/confluence/07-API-레퍼런스.md) | 백엔드 엔드포인트 |
| [08 운영 가이드](docs/confluence/08-운영-가이드.md) | 운영 절차 |
| [09 제약사항 및 알려진 이슈](docs/confluence/09-제약사항-및-알려진-이슈.md) | 한계와 이슈 |
| [10 변경 이력 및 개선 계획](docs/confluence/10-변경-이력-및-개선-계획.md) | 이력·로드맵 |
| [11 Confluence 게시 절차](docs/confluence/11-Confluence-게시-절차.md) | 사내 위키 게시 방법 |
