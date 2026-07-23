import mysql from 'mysql2/promise';
import { getConnectionConfig } from '../config/connections.js';

// 연결(connId)별로 mysql2 pool을 한 번만 만들어 재사용한다. .env에 등록된 DB 개수만큼만
// 생기며 런타임 중 늘어나지 않는다.
const pools = new Map();

/** connId에 해당하는 pool을 반환(없으면 생성)한다. */
export function getPool(connId) {
  if (pools.has(connId)) return pools.get(connId);

  const config = getConnectionConfig(connId);
  if (!config) {
    const err = new Error(`알 수 없는 연결 ID입니다: ${connId}`);
    err.statusCode = 404;
    throw err;
  }

  // multipleStatements는 SQL 실행기(query.js)가 세미콜론으로 구분된 여러 문장을 한 번에
  // 실행하기 위해, 그리고 users.js가 GRANT/REVOKE 여러 개를 한 번의 왕복으로 묶어 보내기
  // 위해 필요하다. 대부분의 라우트는 파라미터 바인딩(?/??)만 쓰지만, schema.js의 컬럼
  // type/defaultValue는 표현식을 받아야 해서 문자열로 그대로 들어간다(별도 문자 차단으로
  // 방어, schema.js 상단 주석 참고) — 이 옵션이 켜져 있어도 그 자체로 새 인젝션 경로가
  // 생기지는 않는다.
  const pool = mysql.createPool({
    host: config.host,
    port: config.port,
    user: config.user,
    password: config.password,
    waitForConnections: true,
    connectionLimit: 10,
    multipleStatements: true,
    dateStrings: true,
  });
  pools.set(connId, pool);
  return pool;
}

/** pool에서 커넥션을 하나 빌려 fn을 실행하고 반드시 반환(release)한다. db가 주어지면 그
 * 스키마로 USE를 실행한 뒤 fn을 호출한다. */
export async function withDbConnection(connId, db, fn) {
  const pool = getPool(connId);
  const conn = await pool.getConnection();
  try {
    if (db) {
      await conn.query('USE ??', [db]);
    }
    // db가 없을 때 fn 안의 쿼리는 반드시 완전히 한정된 이름(`??.??` 또는
    // information_schema.* 등)을 써야 한다 — 이 커넥션은 풀에서 재사용되므로
    // 이전 요청이 USE로 선택해 둔 스키마가 그대로 남아있을 수 있다.
    return await fn(conn);
  } finally {
    conn.release();
  }
}

export function escapeId(identifier) {
  return mysql.escapeId(identifier);
}
