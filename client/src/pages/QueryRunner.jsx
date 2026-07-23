// 임의 SQL을 작성해 실행하고 결과 셋(들)을 탭으로 보여준다. 최근 실행한 쿼리는 세션 동안만
// 유지되는 이력 목록에 남아 클릭으로 재사용할 수 있다.
import { useState } from 'react';
import CodeMirror from '@uiw/react-codemirror';
import { sql } from '@codemirror/lang-sql';
import { Button, Space, Table, Tabs, Typography, message, List } from 'antd';
import { PlayCircleOutlined } from '@ant-design/icons';
import api from '../api/client';
import { useConnection } from '../context/ConnectionContext';
import { useConfirmPassword } from '../hooks/useConfirmPassword';

export default function QueryRunner() {
  const { selectedConn, selectedDb } = useConnection();
  const { confirm, modal: confirmModal } = useConfirmPassword();
  const [query, setQuery] = useState('SELECT * FROM ');
  const [resultSets, setResultSets] = useState([]);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(false);

  // 임의 SQL을 실행하는 기능이라 SELECT/변경 문을 구분하지 않고 실행 전마다 재확인을 받는다.
  const runQuery = async () => {
    if (!selectedConn || !selectedDb) {
      message.warning('연결과 데이터베이스를 먼저 선택하세요.');
      return;
    }
    const token = await confirm();
    if (!token) return;
    setLoading(true);
    try {
      const res = await api.post(
        `/${selectedConn}/${encodeURIComponent(selectedDb)}/query`,
        { sql: query },
        { headers: { 'X-Confirm-Token': token } },
      );
      setResultSets(res.data.resultSets);
      setHistory((prev) => [{ sql: query, at: new Date().toLocaleTimeString() }, ...prev].slice(0, 20));
      message.success('쿼리를 실행했습니다.');
    } catch (err) {
      message.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ display: 'flex', gap: 24, height: '100%' }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <Space style={{ marginBottom: 12 }}>
          <Button type="primary" icon={<PlayCircleOutlined />} loading={loading} onClick={runQuery}>
            실행 (Ctrl+Enter)
          </Button>
        </Space>
        <CodeMirror
          value={query}
          height="200px"
          extensions={[sql()]}
          onChange={setQuery}
          onKeyDown={(e) => {
            if (e.ctrlKey && e.key === 'Enter') runQuery();
          }}
        />
        <div style={{ marginTop: 24 }}>
          {resultSets.length === 0 ? (
            <Typography.Text type="secondary">실행 결과가 여기에 표시됩니다.</Typography.Text>
          ) : (
            <Tabs
              items={resultSets.map((rs, idx) => ({
                key: String(idx),
                label: `결과 ${idx + 1}${rs.affectedRows !== undefined ? ` (영향받은 행 ${rs.affectedRows})` : ''}`,
                children:
                  rs.rows.length > 0 ? (
                    <Table
                      size="small"
                      rowKey={(_, i) => i}
                      dataSource={rs.rows}
                      columns={Object.keys(rs.rows[0]).map((key) => ({ title: key, dataIndex: key, key, ellipsis: true }))}
                      scroll={{ x: true }}
                      pagination={{ pageSize: 50 }}
                    />
                  ) : (
                    <Typography.Text type="secondary">
                      영향받은 행: {rs.affectedRows ?? 0}
                      {rs.insertId ? `, 생성된 ID: ${rs.insertId}` : ''}
                    </Typography.Text>
                  ),
              }))}
            />
          )}
        </div>
      </div>
      <div style={{ width: 280 }}>
        <Typography.Text strong>실행 이력</Typography.Text>
        <List
          size="small"
          dataSource={history}
          renderItem={(item) => (
            <List.Item style={{ cursor: 'pointer' }} onClick={() => setQuery(item.sql)}>
              <div style={{ width: '100%' }}>
                <div style={{ fontSize: 12, color: '#999' }}>{item.at}</div>
                <div style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{item.sql}</div>
              </div>
            </List.Item>
          )}
        />
      </div>
      {confirmModal}
    </div>
  );
}
