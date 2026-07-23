// 테이블/컬럼/인덱스 DDL 관리. 식별자(테이블/컬럼/인덱스명)는 escapeId나 `??`로 이스케이프하고
// 값(comment 등)은 `?` 바인딩하지만, 컬럼 타입(type)과 기본값(defaultValue)은 DEFAULT
// CURRENT_TIMESTAMP 같은 표현식도 받아야 해서 파라미터 바인딩 없이 그대로 SQL에 들어간다.
// 이 라우트는 query.js(임의 SQL 실행)와 같은 신뢰 경계 안에 있어 별도 위험이 아니다.
import { Router } from 'express';
import { withDbConnection, escapeId } from '../db/pool.js';
import { requireConfirm } from '../middleware/auth.js';

const router = Router({ mergeParams: true });

// type/defaultValue는 DEFAULT CURRENT_TIMESTAMP 같은 표현식도 받아야 해서 파라미터 바인딩이
// 불가능하다(파일 상단 주석 참고). query.js와 동일 신뢰 경계 안이라 권한 상승은 아니지만, 문장
// 종결(;)이나 주석(--, /* */)으로 의도치 않은 SQL이 이어붙는 것은 최소한 막는다.
const UNSAFE_SQL_FRAGMENT_RE = /(;|--|#|\/\*|\*\/)/;

/** type/defaultValue에 문장 종결·주석 문자가 섞여 있으면 400을 던진다(value가 문자열이 아니면 통과). */
function assertSafeSqlFragment(value, label) {
  if (typeof value === 'string' && UNSAFE_SQL_FRAGMENT_RE.test(value)) {
    const err = new Error(`${label}에 허용되지 않는 문자(;, --, /* */)가 포함되어 있습니다.`);
    err.statusCode = 400;
    throw err;
  }
}

router.get('/:db/schema/:table', async (req, res, next) => {
  try {
    const { conn, db, table } = req.params;
    const result = await withDbConnection(conn, null, async (c) => {
      const [columns] = await c.query(
        `SELECT COLUMN_NAME AS name, COLUMN_TYPE AS type, IS_NULLABLE AS nullable,
                COLUMN_KEY AS keyType, COLUMN_DEFAULT AS defaultValue, EXTRA AS extra,
                COLUMN_COMMENT AS comment
         FROM information_schema.COLUMNS
         WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?
         ORDER BY ORDINAL_POSITION`,
        [db, table],
      );
      const [[tableInfo]] = await c.query(
        `SELECT TABLE_COMMENT AS comment
         FROM information_schema.TABLES
         WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?`,
        [db, table],
      );
      const [indexes] = await c.query(
        `SELECT INDEX_NAME AS name, COLUMN_NAME AS column_name, NON_UNIQUE AS nonUnique, SEQ_IN_INDEX AS seq
         FROM information_schema.STATISTICS
         WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?
         ORDER BY INDEX_NAME, SEQ_IN_INDEX`,
        [db, table],
      );
      return { columns, indexes, tableComment: tableInfo?.comment || '' };
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.post('/:db/schema/tables', requireConfirm, async (req, res, next) => {
  try {
    const { conn, db } = req.params;
    const { table, columns, tableComment } = req.body || {};
    if (!table || !Array.isArray(columns) || columns.length === 0) {
      return res.status(400).json({ error: '테이블명과 컬럼 정의가 필요합니다.' });
    }
    if (columns.some((col) => !col.name || !col.type)) {
      return res.status(400).json({ error: '모든 컬럼에 컬럼명과 타입이 필요합니다.' });
    }

    const commentValues = [];
    const columnDefs = columns.map((col) => {
      assertSafeSqlFragment(col.type, '컬럼 타입');
      assertSafeSqlFragment(col.defaultValue, '기본값');
      let def = `${escapeId(col.name)} ${col.type}`;
      if (col.nullable === false) def += ' NOT NULL';
      if (col.autoIncrement) def += ' AUTO_INCREMENT';
      if (col.defaultValue !== undefined && col.defaultValue !== null && col.defaultValue !== '') def += ` DEFAULT ${col.defaultValue}`;
      if (col.comment) {
        def += ' COMMENT ?';
        commentValues.push(col.comment);
      }
      return def;
    });
    const pkColumns = columns.filter((col) => col.primaryKey).map((col) => escapeId(col.name));
    if (pkColumns.length > 0) {
      columnDefs.push(`PRIMARY KEY (${pkColumns.join(', ')})`);
    }

    let ddl = `CREATE TABLE ??.?? (${columnDefs.join(', ')})`;
    const params = [db, table, ...commentValues];
    if (tableComment) {
      ddl += ' COMMENT = ?';
      params.push(tableComment);
    }

    await withDbConnection(conn, null, async (c) => {
      await c.query(ddl, params);
    });

    res.status(201).json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.put('/:db/schema/:table/comment', requireConfirm, async (req, res, next) => {
  try {
    const { conn, db, table } = req.params;
    const { comment } = req.body || {};
    await withDbConnection(conn, null, async (c) => {
      await c.query(`ALTER TABLE ??.?? COMMENT = ?`, [db, table, comment || '']);
    });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.delete('/:db/schema/tables/:table', requireConfirm, async (req, res, next) => {
  try {
    const { conn, db, table } = req.params;
    await withDbConnection(conn, null, async (c) => {
      await c.query(`DROP TABLE ??.??`, [db, table]);
    });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.post('/:db/schema/:table/columns', requireConfirm, async (req, res, next) => {
  try {
    const { conn, db, table } = req.params;
    const { name, type, nullable, defaultValue, comment } = req.body || {};
    if (!name || !type) {
      return res.status(400).json({ error: '컬럼명과 타입이 필요합니다.' });
    }
    assertSafeSqlFragment(type, '컬럼 타입');
    assertSafeSqlFragment(defaultValue, '기본값');

    let def = `${escapeId(name)} ${type}`;
    if (nullable === false) def += ' NOT NULL';
    if (defaultValue !== undefined && defaultValue !== null && defaultValue !== '') def += ` DEFAULT ${defaultValue}`;
    const params = [db, table];
    if (comment) {
      def += ' COMMENT ?';
      params.push(comment);
    }

    await withDbConnection(conn, null, async (c) => {
      await c.query(`ALTER TABLE ??.?? ADD COLUMN ${def}`, params);
    });

    res.status(201).json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.put('/:db/schema/:table/columns/:column', requireConfirm, async (req, res, next) => {
  try {
    const { conn, db, table, column } = req.params;
    const { name, type, nullable, defaultValue, comment } = req.body || {};
    if (!name || !type) {
      return res.status(400).json({ error: '변경할 컬럼명과 타입이 필요합니다.' });
    }
    assertSafeSqlFragment(type, '컬럼 타입');
    assertSafeSqlFragment(defaultValue, '기본값');

    let def = `${escapeId(name)} ${type}`;
    if (nullable === false) def += ' NOT NULL';
    // defaultValue는 세 경로(추가/수정/생성) 모두 빈 문자열을 "DEFAULT 미지정"으로 취급한다.
    // 즉 이 UI로는 기존 DEFAULT를 명시적으로 제거할 수 없다(필요하면 SQL 실행기로 처리).
    if (defaultValue !== undefined && defaultValue !== null && defaultValue !== '') def += ` DEFAULT ${defaultValue}`;

    await withDbConnection(conn, null, async (c) => {
      // CHANGE COLUMN은 컬럼 정의를 통째로 교체한다. 이 편집 폼은 name/type/nullable/
      // defaultValue/comment만 다루므로, AUTO_INCREMENT나 ON UPDATE CURRENT_TIMESTAMP 같은
      // 폼에 없는 기존 속성을 그대로 재조립하지 않으면 편집할 때마다 조용히 사라진다. 변경
      // 전 EXTRA를 조회해 흔한 두 속성만 보존한다(그 외 드문 속성은 SQL 실행기로 처리).
      const [[existing]] = await c.query(
        `SELECT EXTRA AS extra FROM information_schema.COLUMNS
         WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
        [db, table, column],
      );
      const extra = (existing?.extra || '').toLowerCase();
      if (extra.includes('on update current_timestamp')) def += ' ON UPDATE CURRENT_TIMESTAMP';
      if (extra.includes('auto_increment')) def += ' AUTO_INCREMENT';

      const params = [db, table, column];
      // comment는 CHANGE COLUMN에서만 빈 문자열도 유효한 값으로 취급한다(설명을 지우는 것과
      // "설명 필드를 건드리지 않음"을 구분해야 하기 때문). ADD COLUMN/CREATE TABLE은
      // 신규 생성이라 이 구분이 필요 없어 truthy 체크만 한다.
      if (comment !== undefined) {
        def += ' COMMENT ?';
        params.push(comment);
      }

      await c.query(`ALTER TABLE ??.?? CHANGE COLUMN ?? ${def}`, params);
    });

    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.delete('/:db/schema/:table/columns/:column', requireConfirm, async (req, res, next) => {
  try {
    const { conn, db, table, column } = req.params;
    await withDbConnection(conn, null, async (c) => {
      await c.query(`ALTER TABLE ??.?? DROP COLUMN ??`, [db, table, column]);
    });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.post('/:db/schema/:table/indexes', requireConfirm, async (req, res, next) => {
  try {
    const { conn, db, table } = req.params;
    const { name, columns, unique } = req.body || {};
    if (!name || !Array.isArray(columns) || columns.length === 0) {
      return res.status(400).json({ error: '인덱스명과 대상 컬럼이 필요합니다.' });
    }

    const columnList = columns.map((c) => escapeId(c)).join(', ');
    const indexType = unique ? 'UNIQUE INDEX' : 'INDEX';

    await withDbConnection(conn, null, async (c) => {
      await c.query(`ALTER TABLE ??.?? ADD ${indexType} ?? (${columnList})`, [db, table, name]);
    });

    res.status(201).json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.delete('/:db/schema/:table/indexes/:indexName', requireConfirm, async (req, res, next) => {
  try {
    const { conn, db, table, indexName } = req.params;
    await withDbConnection(conn, null, async (c) => {
      await c.query(`ALTER TABLE ??.?? DROP INDEX ??`, [db, table, indexName]);
    });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;
