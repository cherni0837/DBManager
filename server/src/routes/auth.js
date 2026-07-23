// 로그인/로그아웃/세션조회는 인증 없이 열려 있고, reauth(재확인 토큰 발급)와
// change-password는 requireAuth로 로그인 상태를 먼저 요구한다.
import { Router } from 'express';
import { verifyPassword, setPassword } from '../config/authStore.js';
import {
  COOKIE_NAME, createSession, destroySession, destroyAllSessions, hasSession, createConfirmToken,
  requireAuth, checkLoginRateLimit, recordFailedLoginAttempt,
} from '../middleware/auth.js';

const router = Router();

router.post('/login', checkLoginRateLimit, async (req, res, next) => {
  try {
    const { password } = req.body || {};
    if (!password || !(await verifyPassword(password))) {
      recordFailedLoginAttempt(req);
      return res.status(401).json({ error: '비밀번호가 올바르지 않습니다.' });
    }
    const token = createSession();
    res.cookie(COOKIE_NAME, token, { httpOnly: true, sameSite: 'lax', maxAge: 30 * 24 * 60 * 60 * 1000 });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.post('/logout', (req, res) => {
  const token = req.cookies?.[COOKIE_NAME];
  if (token) destroySession(token);
  res.clearCookie(COOKIE_NAME);
  res.json({ ok: true });
});

router.get('/session', (req, res) => {
  res.json({ authenticated: hasSession(req.cookies?.[COOKIE_NAME]) });
});

router.post('/reauth', requireAuth, checkLoginRateLimit, async (req, res, next) => {
  try {
    const { password } = req.body || {};
    if (!password || !(await verifyPassword(password))) {
      recordFailedLoginAttempt(req);
      return res.status(401).json({ error: '비밀번호가 올바르지 않습니다.' });
    }
    res.json({ confirmToken: createConfirmToken() });
  } catch (err) {
    next(err);
  }
});

// currentPassword 검증도 /reauth와 동일하게 "맞다/틀리다" 오라클이라, 세션이 탈취된 공격자가
// (마스터 비밀번호 없이도) 이 엔드포인트로 무제한 추측을 시도할 수 있다. /reauth와 동일하게
// rate limit을 걸어야 정책이 일관된다.
router.post('/change-password', requireAuth, checkLoginRateLimit, async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body || {};
    if (!currentPassword || !(await verifyPassword(currentPassword))) {
      recordFailedLoginAttempt(req);
      return res.status(401).json({ error: '현재 비밀번호가 올바르지 않습니다.' });
    }
    if (!newPassword || newPassword.length < 8) {
      return res.status(400).json({ error: '새 비밀번호는 8자 이상이어야 합니다.' });
    }
    await setPassword(newPassword);
    // 비밀번호를 바꾼 순간 그 이전에 발급된 모든 세션(탈취된 세션 포함)을 무효화한다.
    // 현재 세션도 함께 끊기지만, 클라이언트는 AUTH_REQUIRED를 받으면 로그인 화면으로
    // 자동 전환되므로(api/client.js) 다음 로그인만 다시 하면 된다.
    destroyAllSessions();
    res.clearCookie(COOKIE_NAME);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;
