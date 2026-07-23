import './env.js';

// .env의 DB1_*, DB2_*, ... 를 1부터 순번이 끊길 때까지 읽어 여러 DB 서버를 등록한다.
function loadConnections() {
  const connections = [];
  let i = 1;
  while (process.env[`DB${i}_HOST`] || process.env[`DB${i}_NAME`]) {
    connections.push({
      id: `DB${i}`,
      name: process.env[`DB${i}_NAME`] || `DB${i}`,
      host: process.env[`DB${i}_HOST`] || 'localhost',
      port: Number(process.env[`DB${i}_PORT`] || 3306),
      user: process.env[`DB${i}_USER`] || 'root',
      password: process.env[`DB${i}_PASSWORD`] || '',
      database: process.env[`DB${i}_DATABASE`] || undefined,
    });
    i += 1;
  }
  return connections;
}

const connections = loadConnections();

/** 프론트에 노출할 연결 목록 — password는 절대 클라이언트로 내려보내지 않는다. */
export function listConnections() {
  return connections.map(({ password, ...rest }) => rest);
}

export function getConnectionConfig(id) {
  return connections.find((c) => c.id === id);
}
