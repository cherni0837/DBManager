import { Router } from 'express';
import { withDbConnection } from '../db/pool.js';

const router = Router({ mergeParams: true });

// 컬럼 목록과 외래키 관계를 각각 한 번의 쿼리로 가져온 뒤 테이블명 기준으로 메모리에서
// 조합한다 — 테이블마다 쿼리를 나누지 않아 테이블 수가 많아도 쿼리 횟수는 항상 2번이다.
router.get('/:db/erd', async (req, res, next) => {
  try {
    const { conn, db } = req.params;
    const result = await withDbConnection(conn, null, async (c) => {
      const [columnRows] = await c.query(
        `SELECT TABLE_NAME AS tableName, COLUMN_NAME AS columnName, COLUMN_TYPE AS type, COLUMN_KEY AS keyType
         FROM information_schema.COLUMNS
         WHERE TABLE_SCHEMA = ?
         ORDER BY TABLE_NAME, ORDINAL_POSITION`,
        [db],
      );
      const [fkRows] = await c.query(
        `SELECT TABLE_NAME AS fromTable, COLUMN_NAME AS fromColumn,
                REFERENCED_TABLE_NAME AS toTable, REFERENCED_COLUMN_NAME AS toColumn
         FROM information_schema.KEY_COLUMN_USAGE
         WHERE TABLE_SCHEMA = ? AND REFERENCED_TABLE_NAME IS NOT NULL`,
        [db],
      );
      return { columnRows, fkRows };
    });

    const tableMap = new Map();
    for (const col of result.columnRows) {
      if (!tableMap.has(col.tableName)) {
        tableMap.set(col.tableName, { name: col.tableName, columns: [] });
      }
      tableMap.get(col.tableName).columns.push({
        name: col.columnName,
        type: col.type,
        key: col.keyType,
      });
    }

    res.json({
      tables: Array.from(tableMap.values()),
      relations: result.fkRows.map((fk) => ({
        from: fk.fromTable,
        fromColumn: fk.fromColumn,
        to: fk.toTable,
        toColumn: fk.toColumn,
      })),
    });
  } catch (err) {
    next(err);
  }
});

export default router;
