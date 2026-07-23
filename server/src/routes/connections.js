// .env에 등록된 DB 연결 목록(비밀번호 제외)을 프론트에 내려준다.
import { Router } from 'express';
import { listConnections } from '../config/connections.js';

const router = Router();

router.get('/', (req, res) => {
  res.json(listConnections());
});

export default router;
