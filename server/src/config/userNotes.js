/**
 * DB 계정(user@host)의 용도 메모를 연결(connId)별로 로컬 JSON에 저장한다.
 * MySQL/MariaDB 자체에는 계정 단위 코멘트 기능이 없어 앱에서 별도 관리한다.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const STORE_PATH = path.resolve(__dirname, '../../data/user-notes.json');

// user/host, connId는 라우트 파라미터로 그대로 들어와 검증되지 않는다. store가 일반 객체(프로토타입
// 체인이 Object.prototype)면 connId나 key가 "__proto__"일 때 store[connId] 접근이 실제 prototype
// 슬롯을 건드려 store[connId][key] = note가 Object.prototype에 전역으로 프로퍼티를 추가해버린다
// (프로세스 전체에 영향). Object.create(null)로 이 경로 자체를 없앤다.
function toNullProtoStore(plain) {
  return Object.assign(Object.create(null), plain);
}

// GET /:conn/users(계정 목록 새로고침)마다 파일 전체를 다시 읽지 않도록 캐시한다. 이 프로세스가
// 쓰는 경우는 캐시가 항상 최신이지만, 파일이 외부(수동 편집, 다른 인스턴스)에서 바뀌면 그걸 알
// 방법이 없으므로 mtime을 함께 캐시해 매 읽기마다 파일의 mtime만 저렴하게(stat) 확인하고,
// 바뀐 경우에만 실제로 다시 읽는다.
let cachedStore = null;
let cachedMtimeMs = null;

function readStore() {
  if (!fs.existsSync(STORE_PATH)) {
    cachedStore = Object.create(null);
    cachedMtimeMs = null;
    return cachedStore;
  }
  const mtimeMs = fs.statSync(STORE_PATH).mtimeMs;
  if (cachedStore && mtimeMs === cachedMtimeMs) return cachedStore;
  try {
    cachedStore = toNullProtoStore(JSON.parse(fs.readFileSync(STORE_PATH, 'utf-8')));
    cachedMtimeMs = mtimeMs;
  } catch {
    // 메모는 부가 정보라 파일이 손상돼도 계정 목록 자체는 계속 보여야 하므로 빈 값으로 대체한다.
    cachedStore = Object.create(null);
    cachedMtimeMs = mtimeMs;
  }
  return cachedStore;
}

function writeStore(store) {
  // 쓰기가 실패하면(디스크 꽉 참, 잠금 등) 예외가 호출자에게 전파되는데, 캐시를 먼저 갱신해
  // 버리면 메모리(새 값)와 디스크(옛 값)가 어긋난다. 쓰기가 성공한 뒤에만 캐시를 갱신한다.
  fs.mkdirSync(path.dirname(STORE_PATH), { recursive: true });
  fs.writeFileSync(STORE_PATH, JSON.stringify(store, null, 2));
  cachedStore = store;
  cachedMtimeMs = fs.statSync(STORE_PATH).mtimeMs;
}

function key(user, host) {
  return `${user}@${host}`;
}

/** 주어진 연결(connId)에 속한 모든 계정의 메모를 { "user@host": note } 형태로 반환한다. */
export function getNotes(connId) {
  const store = readStore();
  return store[connId] || {};
}

/** 메모를 저장하거나(값이 있으면), 비우면 항목 자체를 삭제해 파일이 계속 커지지 않게 한다. */
export function setNote(connId, user, host, note) {
  // readStore()가 반환하는 객체를 그 자리에서 직접 고치면 cachedStore와 store가 같은 참조가
  // 되어버려, writeStore의 "쓰기 성공 후에만 캐시 갱신" 방어가 무효화된다(이미 캐시가 새
  // 값으로 바뀐 뒤라 write 실패해도 되돌릴 대상이 없음). 복사본을 만들어 그 위에서 수정한다.
  const current = readStore();
  const store = Object.assign(Object.create(null), current);
  store[connId] = store[connId] ? Object.assign(Object.create(null), store[connId]) : Object.create(null);
  const noteKey = key(user, host);
  if (note) {
    store[connId][noteKey] = note;
  } else {
    delete store[connId][noteKey];
  }
  writeStore(store);
}
