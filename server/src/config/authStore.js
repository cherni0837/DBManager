/**
 * 접속 비밀번호를 로컬 파일(server/data/auth-store.json)에 해시로 저장/조회한다.
 * .env의 ACCESS_PASSWORD는 이 파일이 없을 때(최초 실행) 1회만 시드로 쓰이고,
 * 이후 비밀번호 변경은 이 파일만 갱신하므로 .env 값은 더 이상 참조되지 않는다.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import './env.js';
import { hashPassword, verifyPasswordHash } from './passwordHash.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const STORE_PATH = path.resolve(__dirname, '../../data/auth-store.json');

// 로그인마다 디스크를 다시 읽지 않도록 파싱된 내용을 캐시한다. 파일이 매우 작아 개별 읽기
// 비용은 미미하지만, scrypt 비동기화(passwordHash.js)와 같은 로그인 경로에 있어 함께 줄인다.
let cachedStore = null;

// scrypt가 비동기라 ensureStore의 await 구간에서 다른 요청이 끼어들 수 있다. 최초 실행 시점에
// 로그인 요청이 거의 동시에 여러 번 들어오면(더블 클릭 등) 각자 파일 없음을 보고 시드를 중복
// 계산/기록할 수 있으므로, 진행 중인 시드 작업을 in-flight Promise로 공유해 한 번만 실행되게 한다.
let ensuringPromise = null;

/** 저장소 파일이 없으면(최초 실행) .env의 ACCESS_PASSWORD로 시드한다. */
function ensureStore() {
  if (fs.existsSync(STORE_PATH)) return Promise.resolve();
  if (!ensuringPromise) {
    ensuringPromise = (async () => {
      const initialPassword = process.env.ACCESS_PASSWORD;
      if (!initialPassword) {
        throw new Error('최초 실행을 위해 .env에 ACCESS_PASSWORD를 설정해야 합니다.');
      }
      fs.mkdirSync(path.dirname(STORE_PATH), { recursive: true });
      cachedStore = { passwordHash: await hashPassword(initialPassword) };
      fs.writeFileSync(STORE_PATH, JSON.stringify(cachedStore));
    })().catch((err) => {
      // 실패한 Promise를 그대로 캐시해두면(ACCESS_PASSWORD 미설정, 디스크 오류 등 일시적 원인
      // 포함) 원인이 해소돼도 재시도할 방법이 없어 로그인이 영구히 막힌다. 다음 호출이 다시
      // 시도할 수 있도록 실패 시에는 캐시를 비운다.
      ensuringPromise = null;
      cachedStore = null;
      throw err;
    });
  }
  return ensuringPromise;
}

/** 캐시가 있으면 그대로 반환하고, 없으면(최초 호출) 필요 시 시드한 뒤 파일을 읽어 캐시한다. */
async function readStore() {
  if (cachedStore) return cachedStore;
  await ensureStore();
  if (cachedStore) return cachedStore;
  try {
    cachedStore = JSON.parse(fs.readFileSync(STORE_PATH, 'utf-8'));
    return cachedStore;
  } catch {
    // 파일이 손상되면 로그인 자체가 막혀버리므로, 원인을 바로 알 수 있는 메시지로 대체한다.
    const err = new Error(`비밀번호 저장 파일이 손상되었습니다: ${STORE_PATH}`);
    err.statusCode = 500;
    throw err;
  }
}

/** 입력한 평문 비밀번호가 저장된 해시와 일치하는지 확인한다. */
export async function verifyPassword(password) {
  const store = await readStore();
  return verifyPasswordHash(password, store.passwordHash);
}

/** 새 비밀번호를 해시로 저장한다(로그인/재확인 시 이전 비밀번호 검증은 호출자 책임). */
export async function setPassword(newPassword) {
  const nextStore = { passwordHash: await hashPassword(newPassword) };
  // 파일 쓰기가 실패(디스크 꽉 참, 잠금 등)하면 예외가 호출자에게 전파되는데, 캐시를 먼저
  // 갱신해버리면 메모리(새 비밀번호)와 디스크(옛 비밀번호)가 어긋난 채로 남는다. 쓰기가
  // 성공한 뒤에만 캐시를 갱신해 항상 디스크와 일치하게 한다.
  fs.writeFileSync(STORE_PATH, JSON.stringify(nextStore));
  cachedStore = nextStore;
}
