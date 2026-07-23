// 모니터링 대시보드용 DB 서버 상태(SHOW GLOBAL STATUS)와 실행 중인 프로세스 목록을 조회한다.
import { Router } from 'express';
import { withDbConnection } from '../db/pool.js';

const router = Router({ mergeParams: true });

router.get('/status', async (req, res, next) => {
  try {
    const { conn } = req.params;
    const result = await withDbConnection(conn, null, async (c) => {
      const [statusRows] = await c.query('SHOW GLOBAL STATUS');
      const [variableRows] = await c.query(
        "SHOW VARIABLES WHERE Variable_name IN ('max_connections', 'version')",
      );
      const status = Object.fromEntries(statusRows.map((r) => [r.Variable_name, r.Value]));
      const variables = Object.fromEntries(variableRows.map((r) => [r.Variable_name, r.Value]));
      return {
        uptime: Number(status.Uptime || 0),
        threadsConnected: Number(status.Threads_connected || 0),
        threadsRunning: Number(status.Threads_running || 0),
        questions: Number(status.Questions || 0),
        slowQueries: Number(status.Slow_queries || 0),
        maxConnections: Number(variables.max_connections || 0),
        version: variables.version || '',
      };
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.get('/processlist', async (req, res, next) => {
  try {
    const { conn } = req.params;
    const rows = await withDbConnection(conn, null, async (c) => {
      const [result] = await c.query('SHOW FULL PROCESSLIST');
      return result;
    });
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

export default router;
