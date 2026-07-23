// DB 계정(mysql.user) 생성/삭제와 GRANT/REVOKE 권한 관리. 용도 메모(note)는 MySQL에
// 없는 개념이라 userNotes.js를 통해 로컬에 별도 저장한다.
import { Router } from 'express';
import { withDbConnection, escapeId } from '../db/pool.js';
import { requireConfirm } from '../middleware/auth.js';
import { getConnectionConfig } from '../config/connections.js';
import { getNotes, setNote } from '../config/userNotes.js';

const router = Router({ mergeParams: true });

const ALLOWED_PRIVILEGES = [
  'ALL PRIVILEGES',
  'SELECT',
  'INSERT',
  'UPDATE',
  'DELETE',
  'CREATE',
  'DROP',
  'ALTER',
  'INDEX',
  'REFERENCES',
  'CREATE VIEW',
  'SHOW VIEW',
];

/** GRANT/REVOKE 대상(`db.table`)을 만든다. '*'는 MySQL 와일드카드라 이스케이프하면 안 되므로
 * 그대로 두고, 실제 이름만 escapeId로 감싼다. */
function formatTarget(db, table) {
  const dbPart = !db || db === '*' ? '*' : escapeId(db);
  const tablePart = !table || table === '*' ? '*' : escapeId(table);
  return `${dbPart}.${tablePart}`;
}

function validatePrivileges(privileges) {
  if (!Array.isArray(privileges) || privileges.length === 0) {
    const err = new Error('권한을 하나 이상 선택하세요.');
    err.statusCode = 400;
    throw err;
  }
  const invalid = privileges.filter((p) => !ALLOWED_PRIVILEGES.includes(p));
  if (invalid.length > 0) {
    const err = new Error(`허용되지 않은 권한입니다: ${invalid.join(', ')}`);
    err.statusCode = 400;
    throw err;
  }
  return privileges;
}

const GRANT_STATEMENT_RE = /^GRANT\s+(.+?)\s+ON\s+(\*|`[^`]+`|[^.\s]+)\.(\*|`[^`]+`|[^\s]+)\s+TO/i;

// 컬럼 단위 권한(`SELECT (col1, col2), INSERT`)은 괄호 안에 콤마를 포함하므로,
// 단순 split(',')를 쓰면 괄호 내부에서 잘못 끊겨 권한명이 깨진다. 괄호 깊이를 세어
// top-level 콤마에서만 분리한다.
function splitPrivilegeList(raw) {
  const result = [];
  let depth = 0;
  let current = '';
  for (const char of raw) {
    if (char === '(') depth += 1;
    if (char === ')') depth -= 1;
    if (char === ',' && depth === 0) {
      result.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }
  if (current.trim()) result.push(current.trim());
  return result;
}

// "SHOW GRANTS FOR" 결과 문자열에서 db/table 단위 권한만 추출한다 (USAGE 전용 항목은 제외).
function parseGrantStatements(rawGrants) {
  const parsed = [];
  for (const stmt of rawGrants) {
    const m = stmt.match(GRANT_STATEMENT_RE);
    if (!m) continue;
    // 컬럼 단위 권한(`SELECT (col1, col2)`)은 뒤의 컬럼 목록을 떼어내고 기본 권한명만 남긴다.
    // 컬럼 제한이 있더라도 매트릭스 UI에서는 "권한 있음"으로 인식시켜, 관리자가 이미 있는
    // 권한을 없다고 오인해 중복/과다 GRANT를 하지 않도록 한다.
    const privileges = splitPrivilegeList(m[1]).map((p) => p.replace(/\s*\([^)]*\)\s*$/, '').trim().toUpperCase());
    if (privileges.length === 1 && privileges[0] === 'USAGE') continue;
    parsed.push({
      db: m[2].replace(/`/g, ''),
      table: m[3].replace(/`/g, ''),
      privileges,
    });
  }
  return parsed;
}

router.get('/users', async (req, res, next) => {
  try {
    const { conn } = req.params;
    const rows = await withDbConnection(conn, null, async (c) => {
      // account_locked은 MySQL 8.0.16+ 전용 컬럼이라 MariaDB 호환을 위해 제외한다.
      const [result] = await c.query(
        `SELECT User AS user, Host AS host, plugin
         FROM mysql.user
         ORDER BY User, Host`,
      );
      return result;
    });
    const notes = getNotes(conn);
    res.json(rows.map((r) => ({ ...r, note: notes[`${r.user}@${r.host}`] || '' })));
  } catch (err) {
    next(err);
  }
});

router.put('/users/:user/:host/note', requireConfirm, (req, res, next) => {
  try {
    const { conn, user, host } = req.params;
    // 다른 라우트들은 withDbConnection(getPool 경유)이 conn을 자동으로 검증하지만, 이 라우트는
    // DB 커넥션 없이 로컬 파일(userNotes)만 다루므로 그 검증을 거치지 않는다. conn을 그대로
    // 신뢰하면 안 된다 — 명시적으로 검증한다.
    if (!getConnectionConfig(conn)) {
      const err = new Error(`알 수 없는 연결 ID입니다: ${conn}`);
      err.statusCode = 404;
      throw err;
    }
    const { note } = req.body || {};
    setNote(conn, user, host, note || '');
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.post('/users', requireConfirm, async (req, res, next) => {
  try {
    const { conn } = req.params;
    const { user, host, password } = req.body || {};
    if (!user || !password) {
      return res.status(400).json({ error: '계정명과 비밀번호가 필요합니다.' });
    }
    const targetHost = host || 'localhost';

    await withDbConnection(conn, null, async (c) => {
      await c.query('CREATE USER ?@? IDENTIFIED BY ?', [user, targetHost, password]);
    });

    res.status(201).json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.delete('/users/:user/:host', requireConfirm, async (req, res, next) => {
  try {
    const { conn, user, host } = req.params;
    await withDbConnection(conn, null, async (c) => {
      await c.query('DROP USER ?@?', [user, host]);
    });
    setNote(conn, user, host, '');
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.get('/users/:user/:host/grants', async (req, res, next) => {
  try {
    const { conn, user, host } = req.params;
    const rawGrants = await withDbConnection(conn, null, async (c) => {
      const [result] = await c.query('SHOW GRANTS FOR ?@?', [user, host]);
      return result.map((r) => Object.values(r)[0]);
    });
    res.json({ raw: rawGrants, parsed: parseGrantStatements(rawGrants) });
  } catch (err) {
    next(err);
  }
});

// 테이블 x 권한 매트릭스에서 여러 칸을 체크/해제한 뒤 한 번에 적용한다.
// changes: [{ table, add: string[], remove: string[] }]
router.put('/users/:user/:host/grants/apply', requireConfirm, async (req, res, next) => {
  try {
    const { conn, user, host } = req.params;
    const { db, changes } = req.body || {};
    // 이 엔드포인트는 테이블 단위 권한 매트릭스 전용이므로 db는 반드시 특정 스키마명이어야 한다.
    // '*'를 허용하면 클라이언트가 UI를 거치지 않고 직접 요청을 보내 전역(*.*) 권한을 부여할 수 있다.
    if (!db || typeof db !== 'string' || db.trim() === '*') {
      return res.status(400).json({ error: '유효한 데이터베이스를 지정해야 합니다.' });
    }
    if (!Array.isArray(changes) || changes.length === 0) {
      return res.status(400).json({ error: '적용할 변경 사항이 없습니다.' });
    }
    const invalidTable = changes.find((change) => !change.table || typeof change.table !== 'string' || change.table.trim() === '*');
    if (invalidTable) {
      return res.status(400).json({ error: '유효한 테이블을 지정해야 합니다.' });
    }

    // 테이블마다 개별 await로 순차 실행하면 왕복 횟수가 최대 2 * 테이블 수만큼 늘어난다.
    // pool.js에서 이미 켜둔 multipleStatements를 활용해 GRANT/REVOKE 문을 세미콜론으로
    // 이어붙여 한 번의 라운드트립으로 실행한다(각 문장은 기존과 동일하게 ?로 바인딩).
    await withDbConnection(conn, null, async (c) => {
      const statements = [];
      const params = [];
      for (const change of changes) {
        const target = formatTarget(db, change.table);
        if (Array.isArray(change.add) && change.add.length > 0) {
          const privileges = validatePrivileges(change.add);
          statements.push(`GRANT ${privileges.join(', ')} ON ${target} TO ?@?`);
          params.push(user, host);
        }
        if (Array.isArray(change.remove) && change.remove.length > 0) {
          const privileges = validatePrivileges(change.remove);
          statements.push(`REVOKE ${privileges.join(', ')} ON ${target} FROM ?@?`);
          params.push(user, host);
        }
      }
      if (statements.length > 0) {
        await c.query(statements.join('; '), params);
      }
    });

    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;
