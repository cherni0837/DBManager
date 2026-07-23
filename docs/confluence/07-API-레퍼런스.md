# API 레퍼런스

기본 경로는 `/api`다. 인증 표는 전체 경로를, 나머지 표는 `/api`를 제외한 상대 경로를 표시한다. 실제 호출 시 상대 경로 앞에 `/api`를 붙인다. `세션 쿠키`와 `X-Confirm-Token`은 서로 다른 조건이다. `/login`, `/logout`, `/session`은 세션 없이 호출할 수 있고, `/change-password`는 로그인 세션과 `currentPassword`가 필요하지만 재확인 토큰은 사용하지 않는다. 경로 파라미터는 URL 인코딩한다.

이 API는 DBManager 웹 화면을 위한 내부 구현 참고용이며, 외부 시스템 연동 계약으로 지원하지 않는다. `/change-password`를 제외한 변경 요청은 재확인 토큰을 먼저 발급받아 `X-Confirm-Token` 헤더에 넣어야 한다. 대표 본문은 행 수정 `{ "pk": { "id": 1 }, "values": { "name": "값" } }`, SQL 실행 `{ "sql": "SELECT 1" }`, 권한 적용 `{ "db": "대상DB", "changes": [] }` 형태다.

## 인증
| 메서드 | 경로 | 설명 | 세션 쿠키 | 재확인 토큰 |
|---|---|---:|---:|---:|
| POST | `/api/login` | 로그인 | 아니오 | 아니오 |
| POST | `/api/logout` | 로그아웃 | 아니오 | 아니오 |
| GET | `/api/session` | 세션 상태 조회 | 아니오 | 아니오 |
| POST | `/api/reauth` | 1회용 재확인 토큰 발급 | 예 | 아니오 |
| POST | `/api/change-password` | 앱 비밀번호 변경 | 예 | 아니오 |

## 연결·DB
| 메서드 | 경로 | 설명 |
|---|---|---|
| GET | `/connections` | `.env` 연결 목록. 비밀번호 제외 |
| GET | `/:conn/databases` | 사용자 DB 목록 |
| GET | `/:conn/:db/tables` | 테이블 목록과 설명 |

## 테이블 행
| 메서드 | 경로 | 설명 | 재확인 |
|---|---|---|---:|
| GET | `/:conn/:db/:table/columns` | 컬럼 정보 | 아니오 |
| GET | `/:conn/:db/:table/rows` | 페이지 단위 행 조회 | 아니오 |
| POST | `/:conn/:db/:table/rows` | 행 추가 | 예 |
| PUT | `/:conn/:db/:table/rows` | 기본키 기준 행 수정 | 예 |
| DELETE | `/:conn/:db/:table/rows` | 기본키 기준 행 삭제 | 예 |

조회 쿼리 파라미터: `page`, `pageSize`(최대 500), `knownTotal`(클라이언트가 이전에 확인한 총 행 수). 과도한 OFFSET 조회를 막기 위해 OFFSET은 최대 50,000으로 제한된다.

## SQL·스키마
| 메서드 | 경로 | 설명 | 재확인 |
|---|---|---|---:|
| POST | `/:conn/:db/query` | SQL 실행 | 예 |
| GET | `/:conn/:db/schema/:table` | 컬럼·인덱스·설명 조회 | 아니오 |
| POST | `/:conn/:db/schema/tables` | 테이블 생성 | 예 |
| DELETE | `/:conn/:db/schema/tables/:table` | 테이블 삭제 | 예 |
| PUT | `/:conn/:db/schema/:table/comment` | 테이블 설명 변경 | 예 |
| POST | `/:conn/:db/schema/:table/columns` | 컬럼 추가 | 예 |
| PUT | `/:conn/:db/schema/:table/columns/:column` | 컬럼 수정 | 예 |
| DELETE | `/:conn/:db/schema/:table/columns/:column` | 컬럼 삭제 | 예 |
| POST | `/:conn/:db/schema/:table/indexes` | 인덱스 생성 | 예 |
| DELETE | `/:conn/:db/schema/:table/indexes/:index` | 인덱스 삭제 | 예 |

## 사용자·권한·ERD·상태
| 메서드 | 경로 | 설명 | 재확인 |
|---|---|---|---:|
| GET | `/:conn/users` | DB 계정 목록 | 아니오 |
| POST | `/:conn/users` | DB 계정 생성 | 예 |
| DELETE | `/:conn/users/:user/:host` | DB 계정 삭제 | 예 |
| PUT | `/:conn/users/:user/:host/note` | 계정 용도 메모 저장 | 예 |
| GET | `/:conn/users/:user/:host/grants` | 현재 권한 조회 | 아니오 |
| PUT | `/:conn/users/:user/:host/grants/apply` | 테이블 권한 매트릭스 적용 | 예 |
| GET | `/:conn/:db/erd` | ERD 데이터 | 아니오 |
| GET | `/:conn/status` | 서버 상태 | 아니오 |
| GET | `/:conn/processlist` | 프로세스 목록 | 아니오 |
| POST | `/restart` | 개발 서버 재시작 요청 | 예 |

## 오류 응답
오류는 일반적으로 `{ "error": "설명" }` 형태다. 로그인 또는 재확인 필요 오류는 `code` 필드를 포함한다.

| 코드 | 의미 |
|---|---|
| `AUTH_REQUIRED` | 로그인 세션 필요 |
| `CONFIRM_REQUIRED` | 변경 작업 재확인 필요 |

## 변경 요청 참고
`/change-password`를 제외한 변경 요청은 `Content-Type: application/json`과 `X-Confirm-Token: <reauth 응답 토큰>`을 사용한다. 비밀번호 변경은 재확인 토큰 대신 `{ "currentPassword": "현재 비밀번호", "newPassword": "새 비밀번호" }` 본문을 사용한다. 성공 응답은 작업별 JSON이며, 대표 오류 상태는 `400`(입력 검증), `401`(세션 또는 재확인 필요), `404`(대상 없음), `429`(인증 요청 속도 제한)이다.

| 작업 | 필수 본문 예시 |
|---|---|
| 행 추가 | `{ "column": "value" }` |
| 행 수정·삭제 | `{ "pk": { "id": 1 }, "values": { "column": "value" } }` 또는 삭제 시 `{ "pk": { "id": 1 } }` |
| SQL 실행 | `{ "sql": "SELECT 1" }` |
| 계정 생성 | `{ "user": "name", "host": "localhost", "password": "<비밀번호>" }` |
| 권한 적용 | `{ "db": "database", "changes": [] }` |

```json
// 테이블 생성
{ "table": "new_table", "columns": [{ "name": "id", "type": "INT", "primaryKey": true }] }

// 컬럼 추가 또는 수정
{ "name": "status", "type": "VARCHAR(20)", "nullable": false, "defaultValue": "'NEW'", "comment": "상태" }

// 인덱스 생성
{ "name": "idx_status", "columns": ["status"], "unique": false }

// 테이블 권한 적용
{ "db": "database", "changes": [{ "table": "orders", "add": ["SELECT"], "remove": ["UPDATE"] }] }
```

권한 `add`와 `remove`에는 `SELECT`, `INSERT`, `UPDATE`, `DELETE`, `CREATE`, `DROP`, `ALTER`, `INDEX`, `REFERENCES`, `CREATE VIEW`, `SHOW VIEW`만 사용한다.

테이블·컬럼·인덱스 생성과 수정은 화면의 폼 필드를 그대로 JSON으로 전송한다. 직접 호출은 운영 점검 목적에 한정하고, URL 경로의 계정명·호스트·테이블명은 `encodeURIComponent`로 인코딩한다.
