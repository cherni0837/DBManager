/**
 * 스키마 진단 리포트 생성기 (읽기 전용).
 *
 * .env 에 등록된 모든 연결을 순회하며 information_schema 를 조회해
 * docs/schema-review-<YYYY-MM-DD>.md 를 만든다. DDL 은 일절 실행하지 않는다.
 *
 *   node scripts/schema-report.mjs            # docs/schema-review-<오늘>.md
 *   node scripts/schema-report.mjs out.md     # 경로 지정
 *
 * 이 스크립트가 존재하는 이유: 2026-07-20 에 만든 진단 리포트가 앱 재구조화
 * 과정에서 유실됐다. 리포트를 손으로 쓰지 않고 언제든 재생성할 수 있게 한다.
 */
import mysql from 'mysql2/promise';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { listConnections, getConnectionConfig } from '../server/src/config/connections.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SYSTEM_SCHEMAS = ['information_schema', 'mysql', 'performance_schema', 'sys'];

// ── 수집 ─────────────────────────────────────────────────────────────────────

async function collect() {
  const out = { collectedAt: new Date(), connections: [] };

  for (const meta of listConnections()) {
    const cfg = getConnectionConfig(meta.id);
    const entry = { id: meta.id, name: meta.name, host: cfg.host, port: cfg.port, databases: {} };
    let conn;
    try {
      conn = await mysql.createConnection({
        host: cfg.host, port: cfg.port, user: cfg.user, password: cfg.password, connectTimeout: 5000,
      });
      const [ver] = await conn.query('SELECT VERSION() AS v');
      entry.version = ver[0].v;

      const [dbs] = await conn.query('SHOW DATABASES');
      const names = dbs.map((r) => r.Database).filter((n) => !SYSTEM_SCHEMAS.includes(n));

      for (const db of names) {
        const [tables] = await conn.query(
          `SELECT TABLE_NAME AS name, ENGINE AS engine, TABLE_ROWS AS approxRows,
                  DATA_LENGTH AS dataLen, INDEX_LENGTH AS idxLen, TABLE_COMMENT AS comment,
                  CREATE_TIME AS createdAt
             FROM information_schema.TABLES
            WHERE TABLE_SCHEMA = ? AND TABLE_TYPE = 'BASE TABLE' ORDER BY TABLE_NAME`, [db]);

        const [views] = await conn.query(
          `SELECT TABLE_NAME AS name FROM information_schema.TABLES
            WHERE TABLE_SCHEMA = ? AND TABLE_TYPE = 'VIEW' ORDER BY TABLE_NAME`, [db]);

        // 컬럼/인덱스는 뷰까지 함께 반환되므로 실제 테이블로 한정한다. 이걸 빼면 뷰의
        // 컬럼이 통계에 섞여 컬럼 수와 명명 분석이 부풀려진다.
        const tableNames = new Set(tables.map((t) => t.name));

        const [allColumns] = await conn.query(
          `SELECT TABLE_NAME AS t, COLUMN_NAME AS name, COLUMN_TYPE AS type,
                  IS_NULLABLE AS nullable, COLUMN_KEY AS keyType, COLUMN_COMMENT AS comment
             FROM information_schema.COLUMNS
            WHERE TABLE_SCHEMA = ? ORDER BY TABLE_NAME, ORDINAL_POSITION`, [db]);
        const columns = allColumns.filter((c) => tableNames.has(c.t));

        const [allIndexes] = await conn.query(
          `SELECT TABLE_NAME AS t, INDEX_NAME AS name, NON_UNIQUE AS nonUnique,
                  SEQ_IN_INDEX AS seq, COLUMN_NAME AS col
             FROM information_schema.STATISTICS
            WHERE TABLE_SCHEMA = ? ORDER BY TABLE_NAME, INDEX_NAME, SEQ_IN_INDEX`, [db]);
        const indexes = allIndexes.filter((i) => tableNames.has(i.t));

        const [fks] = await conn.query(
          `SELECT TABLE_NAME AS t, CONSTRAINT_NAME AS name, COLUMN_NAME AS col,
                  REFERENCED_TABLE_NAME AS refTable, REFERENCED_COLUMN_NAME AS refCol
             FROM information_schema.KEY_COLUMN_USAGE
            WHERE TABLE_SCHEMA = ? AND REFERENCED_TABLE_NAME IS NOT NULL
            ORDER BY TABLE_NAME, CONSTRAINT_NAME`, [db]);

        // TABLE_ROWS 는 InnoDB 에서 통계 기반 추정치라 실제와 다를 수 있다. 0 으로 보이는
        // 테이블만 실제 COUNT(*) 로 확인한다(전수 COUNT 는 대용량 테이블에서 매우 느림).
        const exactCounts = {};
        for (const t of tables) {
          if (Number(t.approxRows) === 0) {
            const [c] = await conn.query(`SELECT COUNT(*) AS n FROM \`${db}\`.\`${t.name}\``);
            exactCounts[t.name] = Number(c[0].n);
          }
        }

        entry.databases[db] = { tables, views, columns, indexes, fks, exactCounts };
      }
      entry.ok = true;
    } catch (err) {
      entry.ok = false;
      entry.error = `${err.code || ''} ${err.message}`.trim();
    } finally {
      if (conn) await conn.end();
    }
    out.connections.push(entry);
  }
  return out;
}

// ── 리포트 ───────────────────────────────────────────────────────────────────

const fmtBytes = (n) => {
  n = Number(n || 0);
  if (n >= 1024 ** 3) return `${(n / 1024 ** 3).toFixed(1)} GB`;
  if (n >= 1024 ** 2) return `${(n / 1024 ** 2).toFixed(1)} MB`;
  if (n >= 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${n} B`;
};

// 코멘트에 개행이나 파이프가 들어가면 마크다운 표가 깨진다.
const cell = (s) => (s ? String(s).replace(/\r?\n/g, ' ').replace(/\|/g, '\\|').trim() : '');

function render(data) {
  const L = [];
  const w = (s = '') => L.push(s);
  const byName = Object.fromEntries(data.connections.map((c) => [c.name, c]));
  const okConns = data.connections.filter((c) => c.ok);
  const today = data.collectedAt.toISOString().slice(0, 10);

  w(`# 스키마 진단 리포트 (${today})`);
  w();
  w('읽기 전용 조회(`information_schema` + `COUNT(*)`)만 수행했으며 **실제 변경은 없다.**');
  w();
  w('재생성: `node scripts/schema-report.mjs` — 연결 정보는 `.env` 를 사용한다.');
  w();

  for (const c of data.connections.filter((x) => !x.ok)) {
    w(`> ⚠️ **${c.name}(${c.id}) 연결 실패** — ${c.error}. 아래 통계에서 제외됨.`);
    w();
  }

  // 1. 인벤토리
  w('## 1. 인벤토리');
  w();
  w('| 인스턴스 | 데이터베이스 | 테이블 | 뷰 | 컬럼 | 데이터 | 인덱스 | 빈 테이블 |');
  w('|---|---|--:|--:|--:|--:|--:|--:|');
  let totalTables = 0;
  for (const c of okConns) {
    for (const [dbName, db] of Object.entries(c.databases)) {
      const dataLen = db.tables.reduce((n, t) => n + Number(t.dataLen || 0), 0);
      const idxLen = db.tables.reduce((n, t) => n + Number(t.idxLen || 0), 0);
      const empty = Object.values(db.exactCounts).filter((n) => n === 0).length;
      totalTables += db.tables.length;
      w(`| ${c.name} | \`${dbName}\` | ${db.tables.length} | ${db.views.length} | ${db.columns.length} | ${fmtBytes(dataLen)} | ${fmtBytes(idxLen)} | ${empty} |`);
    }
  }
  w();
  w(`총 **${totalTables}개** 테이블. 서버 버전 \`${okConns[0]?.version || '-'}\`.`);
  w();

  // 2. 빈 테이블
  w('## 2. 빈 테이블 (실제 `COUNT(*)` = 0)');
  w();
  w('`TABLE_ROWS` 는 InnoDB 에서 추정치라, 0 으로 보인 테이블만 실제 `COUNT(*)` 로 재확인한 결과다.');
  w('**"비어 있다"가 곧 "지워도 된다"는 뜻은 아니다** — 코멘트를 보고 아직 적재 전인 신규 테이블과 버려진 잔존물을 구분해야 한다.');
  w();
  for (const c of okConns) {
    for (const [dbName, db] of Object.entries(c.databases)) {
      const empty = Object.entries(db.exactCounts).filter(([, n]) => n === 0).map(([t]) => t);
      if (!empty.length) continue;
      w(`### ${c.name} / \`${dbName}\` — ${empty.length}개`);
      w();
      w('| 테이블 | 생성일 | 코멘트 |');
      w('|---|---|---|');
      for (const t of empty) {
        const meta = db.tables.find((x) => x.name === t);
        const created = meta?.createdAt ? String(new Date(meta.createdAt).toISOString().slice(0, 10)) : '-';
        w(`| \`${t}\` | ${created} | ${cell(meta?.comment) || '_(없음)_'} |`);
      }
      w();
    }
  }

  // 3. 인스턴스 비교
  const [A, B] = [byName.KOSPI, byName.KOSDAQ];
  if (A?.ok && B?.ok) {
    w('## 3. KOSPI vs KOSDAQ 스키마 비교');
    w();
    for (const dbName of Object.keys(A.databases)) {
      const a = A.databases[dbName];
      const b = B.databases[dbName];
      if (!b) continue;
      const an = new Set(a.tables.map((t) => t.name));
      const bn = new Set(b.tables.map((t) => t.name));
      const common = [...an].filter((t) => bn.has(t)).sort();
      const onlyA = [...an].filter((t) => !bn.has(t)).sort();
      const onlyB = [...bn].filter((t) => !an.has(t)).sort();

      w(`### \`${dbName}\``);
      w();
      w(`- 공통 **${common.length}개** / KOSPI 전용 **${onlyA.length}개** / KOSDAQ 전용 **${onlyB.length}개**`);
      if (onlyA.length) w(`- KOSPI 전용: ${onlyA.map((t) => `\`${t}\``).join(', ')}`);
      if (onlyB.length) w(`- KOSDAQ 전용: ${onlyB.map((t) => `\`${t}\``).join(', ')}`);
      w();

      const sig = (db, t) => db.columns.filter((c) => c.t === t).map((c) => `${c.name} ${c.type}`);
      const drift = [];
      for (const t of common) {
        const ca = sig(a, t);
        const cb = sig(b, t);
        const onlyInA = ca.filter((x) => !cb.includes(x));
        const onlyInB = cb.filter((x) => !ca.includes(x));
        if (onlyInA.length || onlyInB.length) drift.push({ t, onlyInA, onlyInB });
      }
      if (drift.length === 0) {
        w(`공통 테이블 ${common.length}개는 **컬럼 정의까지 완전히 일치**한다(스키마 드리프트 없음).`);
      } else {
        w(`⚠️ 공통 테이블 중 **${drift.length}개에서 컬럼 차이(스키마 드리프트)** 발견:`);
        w();
        w('| 테이블 | KOSPI 에만 | KOSDAQ 에만 |');
        w('|---|---|---|');
        for (const d of drift) {
          w(`| \`${d.t}\` | ${d.onlyInA.map((x) => `\`${x}\``).join('<br>') || '-'} | ${d.onlyInB.map((x) => `\`${x}\``).join('<br>') || '-'} |`);
        }
      }
      w();
    }
  }

  // 4. FK
  w('## 4. 외래 키');
  w();
  const allFks = [];
  for (const c of okConns) {
    for (const [dbName, db] of Object.entries(c.databases)) {
      for (const f of db.fks) allFks.push({ inst: c.name, db: dbName, ...f });
    }
  }
  if (allFks.length === 0) {
    w('선언된 외래 키가 없다.');
  } else {
    w(`전체 ${totalTables}개 테이블 중 FK 선언은 **${allFks.length}건**뿐이다.`);
    w();
    w('| 인스턴스 | DB | 테이블 | 컬럼 | 참조 대상 |');
    w('|---|---|---|---|---|');
    for (const f of allFks) w(`| ${f.inst} | \`${f.db}\` | \`${f.t}\` | \`${f.col}\` | \`${f.refTable}.${f.refCol}\` |`);
  }
  w();
  w('관계는 대부분 자연키(`stock_code`, `trade_date` 등)로만 연결되는 **의도적 설계**로 보인다. 시계열·시세 데이터에서 대용량 삽입 성능 때문에 FK 를 피하는 것은 흔한 선택이므로, FK 추가를 먼저 제안하지 않는다.');
  w();

  // 5. 명명 일관성
  w('## 5. 명명 일관성');
  w();
  const allCols = [];
  for (const c of okConns) {
    for (const [dbName, db] of Object.entries(c.databases)) {
      for (const col of db.columns) allCols.push({ inst: c.name, db: dbName, ...col });
    }
  }
  const colNames = new Set(allCols.map((c) => c.name));

  w('### 5.1 날짜/시각 컬럼 접미어');
  w();
  const suffixes = new Map();
  for (const name of colNames) {
    const hit = name.match(/(_date|_dt|_day|_time|_at)$/);
    if (!hit) continue;
    if (!suffixes.has(hit[1])) suffixes.set(hit[1], []);
    suffixes.get(hit[1]).push(name);
  }
  w('| 접미어 | 서로 다른 컬럼명 수 | 예시 |');
  w('|---|--:|---|');
  for (const [k, v] of [...suffixes].sort((x, y) => y[1].length - x[1].length)) {
    w(`| \`${k}\` | ${v.length} | ${v.slice(0, 5).map((x) => `\`${x}\``).join(', ')}${v.length > 5 ? ' …' : ''} |`);
  }
  w();

  w('### 5.2 JSON 컬럼 단·복수 혼용');
  w();
  const jsonCols = [...colNames].filter((n) => /_json$/.test(n)).sort();
  w(jsonCols.length ? jsonCols.map((x) => `\`${x}\``).join(', ') : '_해당 없음_');
  w();

  w('### 5.3 기본키 컬럼명');
  w();
  const pkOf = new Map();
  for (const c of okConns) {
    for (const [dbName, db] of Object.entries(c.databases)) {
      const pk = {};
      for (const i of db.indexes) {
        if (i.name !== 'PRIMARY') continue;
        (pk[i.t] ||= []).push(i.col);
      }
      for (const [t, cols] of Object.entries(pk)) pkOf.set(`${c.name}/${dbName}/${t}`, cols);
    }
  }
  const single = [...pkOf.entries()].filter(([, cols]) => cols.length === 1);
  const bareId = single.filter(([, cols]) => cols[0] === 'id');
  const entityId = single.filter(([, cols]) => /_id$/.test(cols[0]));
  w(`- 단일 컬럼 PK ${single.length}개 / 복합 PK ${pkOf.size - single.length}개`);
  w(`- \`<엔티티>_id\` 형태: ${entityId.length}개`);
  w(`- 그냥 \`id\`: ${bareId.length}개${bareId.length ? ` — ${[...new Set(bareId.map(([k]) => k.split('/').pop()))].map((x) => `\`${x}\``).join(', ')}` : ''}`);
  w();

  w('### 5.4 PK 가 없는 테이블');
  w();
  const noPk = [];
  for (const c of okConns) {
    for (const [dbName, db] of Object.entries(c.databases)) {
      const withPk = new Set(db.indexes.filter((i) => i.name === 'PRIMARY').map((i) => i.t));
      for (const t of db.tables) if (!withPk.has(t.name)) noPk.push(`${c.name}/${dbName}/${t.name}`);
    }
  }
  w(noPk.length ? noPk.map((x) => `\`${x}\``).join(', ') : '_없음 — 모든 테이블에 PK 가 있다._');
  w();

  w('### 5.5 enum 값 표기 혼용');
  w();
  const enums = allCols.filter((c) => /^enum\(/i.test(c.type));
  const lower = [];
  let upper = 0;
  for (const c of enums) {
    const vals = [...c.type.matchAll(/'([^']*)'/g)].map((m) => m[1]);
    const allUpper = vals.every((v) => v === v.toUpperCase());
    const allLower = vals.every((v) => v === v.toLowerCase());
    if (allUpper && !allLower) upper += 1;
    else if (allLower && !allUpper) lower.push(`${c.inst}/${c.db}/${c.t}.${c.name}`);
  }
  w(`- 전체 enum 컬럼 ${enums.length}개 중 \`UPPER_CASE\` ${upper}개, \`lower_snake\` ${lower.length}개`);
  if (lower.length) {
    w();
    for (const x of lower) w(`  - \`${x}\``);
  }
  w();

  // 6. 중복 인덱스
  w('## 6. 중복 가능성이 있는 인덱스');
  w();
  w('한 인덱스의 컬럼 목록이 다른 인덱스의 **앞부분과 완전히 같으면**, 앞선 인덱스는 대개 불필요하다 (복합 인덱스는 왼쪽 접두어만으로도 사용 가능하기 때문). 삭제 전 실제 쿼리 패턴 확인이 필요하다.');
  w();
  const dupes = [];
  for (const c of okConns) {
    for (const [dbName, db] of Object.entries(c.databases)) {
      const perTable = {};
      for (const i of db.indexes) {
        ((perTable[i.t] ||= {})[i.name] ||= []).push(i.col);
      }
      for (const [t, idxs] of Object.entries(perTable)) {
        const list = Object.entries(idxs);
        for (const [n1, c1] of list) {
          for (const [n2, c2] of list) {
            if (n1 === n2 || c1.length >= c2.length) continue;
            if (c1.every((col, k) => c2[k] === col)) {
              dupes.push({ inst: c.name, db: dbName, t, redundant: n1, covering: n2, cols1: c1, cols2: c2 });
            }
          }
        }
      }
    }
  }
  if (dupes.length === 0) {
    w('_중복 의심 인덱스 없음._');
  } else {
    w('| 인스턴스 | DB | 테이블 | 불필요 의심 | 포함하는 인덱스 |');
    w('|---|---|---|---|---|');
    for (const d of dupes) {
      w(`| ${d.inst} | \`${d.db}\` | \`${d.t}\` | \`${d.redundant}\` (${d.cols1.join(', ')}) | \`${d.covering}\` (${d.cols2.join(', ')}) |`);
    }
  }
  w();

  // 7. 코멘트
  w('## 7. 문서화(코멘트) 상태');
  w();
  w('| 인스턴스 | DB | 코멘트 없는 테이블 | 코멘트 없는 컬럼 |');
  w('|---|---|--:|--:|');
  for (const c of okConns) {
    for (const [dbName, db] of Object.entries(c.databases)) {
      if (db.tables.length === 0) continue;
      const nt = db.tables.filter((t) => !t.comment).length;
      const nc = db.columns.filter((x) => !x.comment).length;
      w(`| ${c.name} | \`${dbName}\` | ${nt} / ${db.tables.length} | ${nc} / ${db.columns.length} |`);
    }
  }
  w();

  return L.join('\n');
}

// ── 실행 ─────────────────────────────────────────────────────────────────────

const data = await collect();
const defaultPath = path.resolve(
  __dirname, '..', 'docs', `schema-review-${data.collectedAt.toISOString().slice(0, 10)}.md`,
);
const outPath = process.argv[2] ? path.resolve(process.argv[2]) : defaultPath;
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, render(data));
console.log(`리포트 생성: ${outPath}`);
for (const c of data.connections) {
  console.log(c.ok ? `  ${c.name}: OK` : `  ${c.name}: 실패 - ${c.error}`);
}
