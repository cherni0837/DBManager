// 테이블 데이터 CRUD. 행 수정/삭제는 기본키(PK)로 대상을 식별하므로, PK가 없는 테이블은
// 지원하지 않는다(테이블 단위 스키마 변경은 schema.js가 담당).
import { Router } from 'express';
import { withDbConnection, escapeId } from '../db/pool.js';
import { requireConfirm } from '../middleware/auth.js';

const router = Router({ mergeParams: true });

async function getColumns(c, db, table) {
  const [cols] = await c.query(
    `SELECT COLUMN_NAME AS name, COLUMN_TYPE AS type, IS_NULLABLE AS nullable,
            COLUMN_KEY AS keyType, COLUMN_DEFAULT AS defaultValue, EXTRA AS extra,
            COLUMN_COMMENT AS comment
     FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?
     ORDER BY ORDINAL_POSITION`,
    [db, table],
  );
  return cols;
}

function getPkColumns(columns) {
  return columns.filter((col) => col.keyType === 'PRI').map((col) => col.name);
}

router.get('/:db/:table/columns', async (req, res, next) => {
  try {
    const { conn, db, table } = req.params;
    const columns = await withDbConnection(conn, null, (c) => getColumns(c, db, table));
    res.json(columns);
  } catch (err) {
    next(err);
  }
});

// OFFSET이 크면 MySQL이 그만큼 행을 스캔해 버려야 실제로 필요한 pageSize만큼에 도달하므로,
// 대용량 테이블 뒷페이지로 갈수록 응답이 선형으로 느려진다. 커서(keyset) 페이지네이션으로
// 전환하면 이 문제는 없지만, 현재 UI(임의 페이지 번호로 점프 가능한 antd Table)가 순차 접근만
// 가능한 커서 방식과 근본적으로 맞지 않아, 과도한 OFFSET만 막는 상한으로 완화한다.
const MAX_OFFSET = 50000;

router.get('/:db/:table/rows', async (req, res, next) => {
  try {
    const { conn, db, table } = req.params;
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(500, Math.max(1, Number(req.query.pageSize) || 50));
    const offset = (page - 1) * pageSize;
    if (offset > MAX_OFFSET) {
      const err = new Error(`페이지가 너무 뒤쪽입니다. 최대 ${Math.floor(MAX_OFFSET / pageSize) + 1}페이지까지만 조회할 수 있습니다.`);
      err.statusCode = 400;
      throw err;
    }
    // 페이지 이동만으로는 행 수가 바뀌지 않으므로, 클라이언트가 직전에 받은 정확한 total을
    // 다시 보내오면 COUNT(*) 풀스캔을 건너뛴다. 행이 추가/삭제된 뒤에는 클라이언트가
    // knownTotal 없이 요청해 항상 새로 카운트한다.
    const knownTotal = Number(req.query.knownTotal);
    const skipCount = Number.isInteger(knownTotal) && knownTotal >= 0;

    const result = await withDbConnection(conn, null, async (c) => {
      let total = knownTotal;
      if (!skipCount) {
        const [[countRow]] = await c.query(`SELECT COUNT(*) AS total FROM ??.??`, [db, table]);
        total = countRow.total;
      }
      const [rows] = await c.query(
        `SELECT * FROM ??.?? LIMIT ? OFFSET ?`,
        [db, table, pageSize, offset],
      );
      return { total, rows };
    });

    res.json({ page, pageSize, total: result.total, rows: result.rows });
  } catch (err) {
    next(err);
  }
});

router.post('/:db/:table/rows', requireConfirm, async (req, res, next) => {
  try {
    const { conn, db, table } = req.params;
    const values = req.body || {};
    const columnNames = Object.keys(values);
    if (columnNames.length === 0) {
      return res.status(400).json({ error: '삽입할 컬럼 값이 없습니다.' });
    }

    await withDbConnection(conn, null, async (c) => {
      const columnList = columnNames.map((name) => escapeId(name)).join(', ');
      const placeholders = columnNames.map(() => '?').join(', ');
      await c.query(
        `INSERT INTO ??.?? (${columnList}) VALUES (${placeholders})`,
        [db, table, ...columnNames.map((name) => values[name])],
      );
    });

    res.status(201).json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.put('/:db/:table/rows', requireConfirm, async (req, res, next) => {
  try {
    const { conn, db, table } = req.params;
    const { pk, values } = req.body || {};
    if (!pk || Object.keys(pk).length === 0) {
      return res.status(400).json({ error: '수정 대상을 식별할 기본키 값이 필요합니다.' });
    }
    if (!values || Object.keys(values).length === 0) {
      return res.status(400).json({ error: '수정할 값이 없습니다.' });
    }

    await withDbConnection(conn, null, async (c) => {
      const columns = await getColumns(c, db, table);
      const pkColumns = getPkColumns(columns);
      if (pkColumns.length === 0) {
        const err = new Error('이 테이블은 기본키가 없어 개별 행 수정을 지원하지 않습니다.');
        err.statusCode = 400;
        throw err;
      }

      const setNames = Object.keys(values);
      const setClause = setNames.map((name) => `${escapeId(name)} = ?`).join(', ');
      const whereClause = pkColumns.map((name) => `${escapeId(name)} = ?`).join(' AND ');

      await c.query(
        `UPDATE ??.?? SET ${setClause} WHERE ${whereClause}`,
        [db, table, ...setNames.map((name) => values[name]), ...pkColumns.map((name) => pk[name])],
      );
    });

    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.delete('/:db/:table/rows', requireConfirm, async (req, res, next) => {
  try {
    const { conn, db, table } = req.params;
    const { pk } = req.body || {};
    if (!pk || Object.keys(pk).length === 0) {
      return res.status(400).json({ error: '삭제 대상을 식별할 기본키 값이 필요합니다.' });
    }

    await withDbConnection(conn, null, async (c) => {
      const columns = await getColumns(c, db, table);
      const pkColumns = getPkColumns(columns);
      if (pkColumns.length === 0) {
        const err = new Error('이 테이블은 기본키가 없어 개별 행 삭제를 지원하지 않습니다.');
        err.statusCode = 400;
        throw err;
      }

      const whereClause = pkColumns.map((name) => `${escapeId(name)} = ?`).join(' AND ');
      await c.query(
        `DELETE FROM ??.?? WHERE ${whereClause}`,
        [db, table, ...pkColumns.map((name) => pk[name])],
      );
    });

    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;
