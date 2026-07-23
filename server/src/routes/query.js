import { Router } from 'express';
import { withDbConnection } from '../db/pool.js';
import { requireConfirm } from '../middleware/auth.js';

const router = Router({ mergeParams: true });

// 사용자가 입력한 SQL을 그대로 실행하는 것이 이 라우트의 목적이라, SELECT/변경 문을
// 구분하지 않고 매 호출마다 재확인(requireConfirm)을 요구한다.
router.post('/:db/query', requireConfirm, async (req, res, next) => {
  try {
    const { conn, db } = req.params;
    const { sql } = req.body || {};
    if (typeof sql !== 'string' || !sql.trim()) {
      return res.status(400).json({ error: '실행할 SQL을 입력하세요.' });
    }

    const result = await withDbConnection(conn, db, async (c) => {
      const [rowsOrSets, fields] = await c.query(sql);
      return { rowsOrSets, fields };
    });

    // mysql2는 다중 statement 실행 시 fields[i]가 "그 문장의 컬럼 목록"(SELECT면 배열,
    // 비SELECT면 null)이 되고, 단일 statement면 fields 자체가 컬럼 정의 객체의 평평한
    // 배열이 된다. 그래서 fields[0]이 배열인지만 보면 "SET; SELECT"처럼 첫 문장이
    // 비SELECT인 다중 statement를 fields[0]===null이라 단일로 오판한다(실제 DB로 검증함).
    // null도 함께 봐야 이 경우를 정확히 다중으로 분류한다.
    const isMultiStatement = Array.isArray(result.rowsOrSets)
      && Array.isArray(result.fields)
      && (result.fields[0] === null || Array.isArray(result.fields[0]));
    const resultSets = isMultiStatement ? result.rowsOrSets : [result.rowsOrSets];

    res.json({
      resultSets: resultSets.map((set) => ({
        rows: Array.isArray(set) ? set : [],
        affectedRows: set && typeof set.affectedRows === 'number' ? set.affectedRows : undefined,
        insertId: set && typeof set.insertId === 'number' ? set.insertId : undefined,
      })),
    });
  } catch (err) {
    next(err);
  }
});

export default router;
