import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireConfirm } from '../middleware/auth.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// .json 확장자여야 nodemon 기본 감시 대상(js/mjs/cjs/json)에 걸려 재시작이 트리거된다.
const RESTART_TRIGGER_PATH = path.resolve(__dirname, '../restart-trigger.json');

const router = Router();

// 응답을 먼저 보낸 뒤(200ms 지연) 트리거 파일을 건드린다 — 순서를 바꾸면 프로세스가
// 재시작되면서 응답이 끊겨 클라이언트가 실패로 오인할 수 있다.
router.post('/restart', requireConfirm, (req, res) => {
  res.json({ ok: true });
  setTimeout(() => {
    // 백신 실시간 검사/OneDrive 동기화 등으로 파일이 잠겨 있으면(EBUSY/EPERM) 또는 디스크 공간
    // 부족(ENOSPC) 시 여기서 예외가 나면 try/catch 없이는 uncaughtException으로 프로세스 전체가
    // 죽어(세션/커넥션 풀 전부 초기화) "재시작 한 번 실패"가 "서비스 전체 중단"으로 번진다.
    try {
      fs.writeFileSync(RESTART_TRIGGER_PATH, JSON.stringify({ restartedAt: new Date().toISOString() }));
    } catch (err) {
      console.error('재시작 트리거 파일 쓰기 실패:', err);
    }
  }, 200);
});

export default router;
