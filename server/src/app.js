/**
 * Express 앱 조립부. 인증 라우터(auth)만 requireAuth 이전에 열어두고,
 * 그 뒤의 모든 /api 라우트는 로그인 세션이 있어야 접근 가능하도록 미들웨어 순서를 고정한다.
 */
import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import authRouter from './routes/auth.js';
import connectionsRouter from './routes/connections.js';
import databasesRouter from './routes/databases.js';
import rowsRouter from './routes/rows.js';
import queryRouter from './routes/query.js';
import schemaRouter from './routes/schema.js';
import statusRouter from './routes/status.js';
import usersRouter from './routes/users.js';
import erdRouter from './routes/erd.js';
import systemRouter from './routes/system.js';
import { requireAuth } from './middleware/auth.js';

const app = express();

// 정상 사용 경로는 Vite 프록시를 통한 동일 출처 요청뿐이므로, origin을 이 목록으로 고정해
// 로그인된 브라우저를 경유한 CSRF/DNS rebinding으로 조회성 엔드포인트가 악용되는 것을 막는다.
const ALLOWED_ORIGINS = ['http://localhost:5173', 'http://127.0.0.1:5173'];
app.use(cors({ origin: ALLOWED_ORIGINS, credentials: true }));
app.use(express.json());
app.use(cookieParser());

app.use('/api', authRouter);
app.use('/api', requireAuth);

app.use('/api', systemRouter);
app.use('/api/connections', connectionsRouter);
app.use('/api/:conn', databasesRouter);
app.use('/api/:conn', rowsRouter);
app.use('/api/:conn', queryRouter);
app.use('/api/:conn', schemaRouter);
app.use('/api/:conn', statusRouter);
app.use('/api/:conn', usersRouter);
app.use('/api/:conn', erdRouter);

// 4xx(statusCode < 500)는 라우트 코드가 사용자에게 보여줄 의도로 직접 만든 메시지라 그대로
// 노출한다. 5xx(statusCode 없음, 또는 authStore처럼 500을 직접 세팅한 경우 포함)는 mysql2/Node
// 등에서 올라왔거나 파일 경로 같은 서버 내부 정보를 담고 있을 수 있으므로, 원본 message 대신
// err.code 화이트리스트로만 안내하고 원본은 위 console.error로만 서버 로그에 남긴다.
const KNOWN_ERROR_MESSAGES = {
  ECONNREFUSED: 'DB 서버에 연결할 수 없습니다.',
  ETIMEDOUT: 'DB 서버 응답이 시간 초과되었습니다.',
  ER_ACCESS_DENIED_ERROR: 'DB 인증에 실패했습니다.',
};

/** 모든 라우트 에러를 여기서 JSON으로 통일해 응답한다. AUTH_REQUIRED/CONFIRM_REQUIRED는
 * 프론트가 401을 구분(로그인 화면 vs 재확인 모달)해야 해서 code로 별도 전달한다. */
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  const statusCode = err.statusCode || 500;
  const codeSuffix = err.code ? ` (code: ${err.code})` : '';

  // mysql2는 실패한 쿼리의 완성 SQL(바인딩 값이 치환된 상태)을 err.sql에 그대로 담는다.
  // CREATE USER ... IDENTIFIED BY '평문비밀번호' 같은 문장이 실패하면 콘솔에 새 DB 계정
  // 비밀번호가 그대로 남으므로, err.sql은 로그에서 제외하고 스택/코드만 남긴다.
  if (statusCode < 500) {
    // 4xx는 로그인 만료·비밀번호 재확인 필요처럼 정상 운영 중 늘 발생하는 상태다. 스택을
    // 남기면 401 한 번에 10줄이 쌓여, 진짜 크래시를 추적할 때 로그를 읽을 수 없게 된다
    // (실제로 vite 크래시를 추적할 때 이 노이즈가 방해가 됐다). 한 줄 요약만 남긴다.
    // 쿼리스트링은 조회 조건 값이 그대로 들어올 수 있어 경로만 남긴다.
    const path = req.originalUrl.split('?')[0];
    console.warn(`${statusCode} ${req.method} ${path} - ${err.message}${codeSuffix}`);
  } else {
    console.error(err.stack || err.message, codeSuffix.trim());
  }

  const message = statusCode < 500 ? err.message : (KNOWN_ERROR_MESSAGES[err.code] || '서버 오류가 발생했습니다.');
  const body = { error: message };
  if (err.code === 'AUTH_REQUIRED' || err.code === 'CONFIRM_REQUIRED') body.code = err.code;
  res.status(statusCode).json(body);
});

export default app;
