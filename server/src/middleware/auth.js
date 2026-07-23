/**
 * 세션(로그인 유지)과 confirm-token(변경 작업 직전 비밀번호 재확인) 두 종류의 인증 상태를
 * 메모리에만 보관한다. 둘 다 서버 재시작 시 초기화되며, 이는 의도된 동작이다.
 */
import crypto from 'node:crypto';

export const COOKIE_NAME = 'dbmanager_session';
const CONFIRM_TOKEN_TTL_MS = 60 * 1000;
// 쿠키 maxAge(30일)와 별개로 서버 메모리의 세션도 만료시킨다. TTL이 없으면 브라우저를 그냥
// 닫아버린 세션이 sessions에 무기한 남아 완만한 메모리 누수가 되고, 비밀번호를 바꿔도 탈취된
// 세션이 계속 유효하게 된다.
const SESSION_TTL_MS = 24 * 60 * 60 * 1000;

const sessions = new Map(); // token -> expiresAt
const confirmTokens = new Map(); // token -> expiresAt

/** 로그인 성공 시 세션 토큰을 발급한다. */
export function createSession() {
  // hasSession은 조회된 토큰만 지연 청소하므로, 로그아웃 없이 브라우저를 닫아버린 세션은
  // 다시 조회되지 않는 한 만료 후에도 Map에 남는다. confirmTokens와 같은 방식으로, 새 세션을
  // 발급할 때마다 만료된 항목을 함께 청소해 이런 세션이 무기한 쌓이지 않게 한다.
  const now = Date.now();
  for (const [t, expiresAt] of sessions) {
    if (expiresAt < now) sessions.delete(t);
  }
  const token = crypto.randomBytes(32).toString('hex');
  sessions.set(token, now + SESSION_TTL_MS);
  return token;
}

/** 로그아웃 시 세션 토큰 하나를 폐기한다. */
export function destroySession(token) {
  sessions.delete(token);
}

/** 비밀번호 변경 시 탈취된 세션이 계속 유효하지 않도록 모든 세션을 무효화한다. */
export function destroyAllSessions() {
  sessions.clear();
}

/** 토큰이 유효한(발급됐고 아직 만료되지 않은) 세션인지 확인한다. 조회하는 김에 만료된
 * 항목이면 함께 지운다. */
export function hasSession(token) {
  if (!token) return false;
  const expiresAt = sessions.get(token);
  if (!expiresAt) return false;
  if (expiresAt < Date.now()) {
    sessions.delete(token);
    return false;
  }
  return true;
}

// /login, /reauth, /change-password는 비밀번호를 검증하는 오라클(맞다/틀리다 응답)이라
// 브루트포스에 노출된다. scrypt 자체가 느리긴 하지만 rate limit이 없으면 반복 시도를 막을
// 수단이 전혀 없다. IP당 "실패한" 시도 횟수를 세는 가장 단순한 방식으로 제한한다 — 이 서버는
// trust proxy를 켜지 않은 127.0.0.1 전용 로컬 툴이라 req.ip가 사실상 항상 동일해, 실질적으로는
// IP별이 아니라 전역 5회/분 제한으로 동작한다(이 배포 형태에서는 의도한 동작과 같음).
//
// 성공한 시도는 세지 않는다: 편집 작업마다 /reauth를 호출하는 정상 사용 패턴에서 성공까지
// 카운트하면, 1분 안에 여섯 번째 확정 작업을 하는 순간 "로그인 시도가 너무 많습니다"로
// 잠겨버린다(브루트포스가 아닌데도). 방어 대상은 틀린 비밀번호 반복 시도이므로, 검증 성공
// 여부를 아는 라우트 핸들러가 실패했을 때만 recordFailedLoginAttempt를 호출해 카운트한다.
const LOGIN_RATE_LIMIT_WINDOW_MS = 60 * 1000;
const LOGIN_RATE_LIMIT_MAX_ATTEMPTS = 5;
const loginAttempts = new Map(); // ip -> timestamp[]

/** IP당(이 배포에서는 사실상 전역) 60초에 5회 넘게 실패했으면 429로 차단한다. */
export function checkLoginRateLimit(req, res, next) {
  const ip = req.ip;
  const now = Date.now();
  const attempts = (loginAttempts.get(ip) || []).filter((t) => now - t < LOGIN_RATE_LIMIT_WINDOW_MS);
  if (attempts.length >= LOGIN_RATE_LIMIT_MAX_ATTEMPTS) {
    const err = new Error('비밀번호 시도가 너무 많습니다. 잠시 후 다시 시도하세요.');
    err.statusCode = 429;
    return next(err);
  }
  loginAttempts.set(ip, attempts);
  next();
}

/** 비밀번호 검증에 실패했을 때만 호출해 그 IP의 실패 횟수를 1 늘린다. */
export function recordFailedLoginAttempt(req) {
  const ip = req.ip;
  const now = Date.now();
  const attempts = (loginAttempts.get(ip) || []).filter((t) => now - t < LOGIN_RATE_LIMIT_WINDOW_MS);
  attempts.push(now);
  loginAttempts.set(ip, attempts);
}

/** 로그인 세션이 없으면 401(AUTH_REQUIRED)로 막는다. login/logout/session을 제외한 모든
 * /api 라우트 앞에 걸려 있다(app.js 참고). */
export function requireAuth(req, res, next) {
  if (hasSession(req.cookies?.[COOKIE_NAME])) return next();
  const err = new Error('로그인이 필요합니다.');
  err.statusCode = 401;
  err.code = 'AUTH_REQUIRED';
  next(err);
}

/** /reauth에서 비밀번호를 다시 맞춘 직후 1회용 토큰을 발급한다. 이 토큰이 있어야 실제
 * 변경(POST/PUT/DELETE) 요청이 통과한다(requireConfirm). */
export function createConfirmToken() {
  // 사용되지 않고 버려진(모달 취소, 페이지 이탈 등) 만료 토큰이 Map에 무한정 쌓이는 것을
  // 막기 위해, 새 토큰을 발급할 때마다 만료된 항목을 함께 청소한다.
  const now = Date.now();
  for (const [t, expiresAt] of confirmTokens) {
    if (expiresAt < now) confirmTokens.delete(t);
  }
  const token = crypto.randomBytes(32).toString('hex');
  confirmTokens.set(token, now + CONFIRM_TOKEN_TTL_MS);
  return token;
}

/** X-Confirm-Token 헤더로 전달된 토큰이 유효한지 확인하고, 성공/실패와 무관하게 즉시
 * 소모(1회용)한다. */
export function requireConfirm(req, res, next) {
  const token = req.header('X-Confirm-Token');
  const expiresAt = token ? confirmTokens.get(token) : undefined;
  confirmTokens.delete(token); // 1회용: 성공/실패 여부와 관계없이 즉시 소모

  if (!expiresAt || expiresAt < Date.now()) {
    const err = new Error('비밀번호 재확인이 필요합니다.');
    err.statusCode = 401;
    err.code = 'CONFIRM_REQUIRED';
    return next(err);
  }
  next();
}
