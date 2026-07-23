import crypto from 'node:crypto';
import { promisify } from 'node:util';

// scryptSync(동기)는 Node 단일 이벤트 루프를 계산이 끝날 때까지 통째로 막는다. /login은 인증
// 없이도 호출 가능한 엔드포인트라, 동기 버전을 쓰면 요청 한 번만으로 다른 모든 사용자의 요청까지
// 지연시키는 DoS 벡터가 된다. 비동기 scrypt로 이벤트 루프를 막지 않게 한다.
const scryptAsync = promisify(crypto.scrypt);

/** scrypt로 비밀번호를 해시한다. salt를 매번 새로 뽑아 "salt:hash" 형태로 함께 저장한다. */
export async function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = (await scryptAsync(password, salt, 64)).toString('hex');
  return `${salt}:${hash}`;
}

/** timingSafeEqual로 비교해 타이밍 공격으로 해시를 추측할 수 없게 한다. */
export async function verifyPasswordHash(password, stored) {
  const [salt, hash] = stored.split(':');
  if (!salt || !hash) return false; // 저장 파일이 손상되어 형식이 깨진 경우
  const hashBuffer = Buffer.from(hash, 'hex');
  const candidateBuffer = await scryptAsync(password, salt, 64);
  return hashBuffer.length === candidateBuffer.length && crypto.timingSafeEqual(hashBuffer, candidateBuffer);
}
