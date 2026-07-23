// DB 서버 안의 데이터베이스 목록과 각 DB 안의 테이블 목록을 조회한다.
import { Router } from 'express';
import { withDbConnection } from '../db/pool.js';

const router = Router({ mergeParams: true });

const SYSTEM_SCHEMAS = ['information_schema', 'mysql', 'performance_schema', 'sys'];

router.get('/databases', async (req, res, next) => {
  try {
    const { conn } = req.params;
    const rows = await withDbConnection(conn, null, async (c) => {
      const [result] = await c.query('SHOW DATABASES');
      return result;
    });
    const databases = rows
      .map((r) => r.Database)
      .filter((name) => !SYSTEM_SCHEMAS.includes(name));
    res.json(databases);
  } catch (err) {
    next(err);
  }
});

router.get('/:db/tables', async (req, res, next) => {
  try {
    const { conn, db } = req.params;
    const rows = await withDbConnection(conn, null, async (c) => {
      const [result] = await c.query(
        `SELECT TABLE_NAME AS name, TABLE_ROWS AS approxRows, ENGINE AS engine, TABLE_COMMENT AS comment
         FROM information_schema.TABLES
         WHERE TABLE_SCHEMA = ? AND TABLE_TYPE = 'BASE TABLE'
         ORDER BY TABLE_NAME`,
        [db],
      );
      return result;
    });
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

export default router;
