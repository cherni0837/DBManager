// TableBrowser/SchemaManager에서 문자 그대로 동일하게 반복되던 "테이블 목록 로드" 로직을
// 하나로 모은다.
import { useEffect, useState } from 'react';
import { message } from 'antd';
import api from '../api/client';

export function useTables(selectedConn, selectedDb) {
  const [tables, setTables] = useState([]);

  const loadTables = () => {
    if (!selectedConn || !selectedDb) return;
    api
      .get(`/${selectedConn}/${encodeURIComponent(selectedDb)}/tables`)
      .then((res) => setTables(res.data))
      .catch((err) => message.error(err.message));
  };

  useEffect(() => {
    loadTables();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedConn, selectedDb]);

  return { tables, loadTables };
}
