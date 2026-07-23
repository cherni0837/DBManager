// 앱 전역에서 "현재 선택된 연결/DB"를 공유한다. 연결이 바뀌면 그 안의 DB 목록을 다시
// 불러오고 첫 번째 DB를 기본 선택으로 잡는다.
import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { message } from 'antd';
import api from '../api/client';

const ConnectionContext = createContext(null);

export function ConnectionProvider({ children }) {
  const [connections, setConnections] = useState([]);
  const [selectedConn, setSelectedConn] = useState(null);
  const [databases, setDatabases] = useState([]);
  const [selectedDb, setSelectedDb] = useState(null);

  useEffect(() => {
    api.get('/connections').then((res) => {
      setConnections(res.data);
      if (res.data.length > 0) setSelectedConn(res.data[0].id);
    }).catch((err) => message.error(err.message));
  }, []);

  useEffect(() => {
    if (!selectedConn) return undefined;
    setSelectedDb(null);
    setDatabases([]);
    // 연결을 빠르게 여러 번 전환하면 이전 요청이 나중에 응답할 수 있다. 이 effect가
    // 재실행(=selectedConn이 다시 바뀜)되면 이전 요청의 응답은 stale로 간주해 무시한다.
    let cancelled = false;
    api.get(`/${selectedConn}/databases`).then((res) => {
      if (cancelled) return;
      setDatabases(res.data);
      if (res.data.length > 0) setSelectedDb(res.data[0]);
    }).catch((err) => {
      if (!cancelled) message.error(err.message);
    });
    return () => {
      cancelled = true;
    };
  }, [selectedConn]);

  const value = useMemo(
    () => ({ connections, selectedConn, setSelectedConn, databases, selectedDb, setSelectedDb }),
    [connections, selectedConn, databases, selectedDb],
  );

  return <ConnectionContext.Provider value={value}>{children}</ConnectionContext.Provider>;
}

export function useConnection() {
  const ctx = useContext(ConnectionContext);
  if (!ctx) throw new Error('useConnection은 ConnectionProvider 내부에서만 사용할 수 있습니다.');
  return ctx;
}
