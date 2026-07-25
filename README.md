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
